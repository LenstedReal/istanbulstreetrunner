import { Platform } from "react-native";

import type { Ads, Audience } from "./ads.web";

// Guarded require: Expo Go has no native AdMob module, development/production builds do.
let native: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  native = require("react-native-google-mobile-ads");
  if (!native?.default) native = null;
} catch {
  native = null;
}

const noAds: Ads = {
  available: false,
  setAudience() {},
  async initialize() {
    return false;
  },
  canRequestAds: () => false,
  privacyOptionsRequired: () => false,
  async showPrivacyOptions() {},
  interstitialReady: () => false,
  async showInterstitial() {
    return false;
  },
  async showRewarded() {
    return false;
  },
};

const LOAD_WAIT_MS = 8000; // longest wait for a rewarded ad the player asked for
const OPEN_WATCHDOG_MS = 120_000; // an opened ad that never reports "closed" still settles

function buildAds(): Ads {
  const { AdEventType, AdsConsent, AdsConsentPrivacyOptionsRequirementStatus, InterstitialAd, MaxAdContentRating, RewardedAd, RewardedAdEventType, TestIds, default: mobileAds } = native;

  const prodInterstitial = Platform.OS === "ios" ? process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL : process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL;
  const prodRewarded = Platform.OS === "ios" ? process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED : process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED;
  // Google test units in development builds and while EXPO_PUBLIC_ADS_TEST_MODE=1 (before the
  // Play release); the publisher's units only in release builds with test mode off.
  const testMode = __DEV__ || process.env.EXPO_PUBLIC_ADS_TEST_MODE === "1";
  const interstitialId = testMode || !prodInterstitial ? TestIds.INTERSTITIAL : prodInterstitial;
  const rewardedId = testMode || !prodRewarded ? TestIds.REWARDED : prodRewarded;

  // Personalisation follows the UMP/TCF consent signal the SDK reads itself.
  const request = {};
  // Diagnostics: the last thing each step reported, shown from Settings (tap the version 7 times).
  const diag = { sdk: "not started", consent: "not asked", interstitial: "not requested", rewarded: "not requested" };
  const errText = (e: any) => `${e?.code ?? ""} ${e?.message ?? String(e)}`.trim();
  const track = (ad: any, key: "interstitial" | "rewarded") => {
    try {
      // a rewarded ad reports loading with its own event type
      ad.addAdEventListener(key === "rewarded" ? RewardedAdEventType.LOADED : AdEventType.LOADED, () => (diag[key] = "LOADED " + new Date().toLocaleTimeString()));
      ad.addAdEventListener(AdEventType.ERROR, (e: any) => (diag[key] = "ERROR " + errText(e)));
    } catch {
      /* diagnostics only */
    }
    return ad;
  };
  let interstitial = track(InterstitialAd.createForAdRequest(interstitialId, request), "interstitial");
  let rewarded = track(RewardedAd.createForAdRequest(rewardedId, request), "rewarded");
  let initialized = false;
  let initializing: Promise<boolean> | null = null;
  let canRequest = false;
  let privacyRequired = false;
  let showing = false;
  // Play Families policy: nothing is requested until the neutral age screen has answered.
  let audience: Audience | null = null;
  const underAge = () => audience === "child" || audience === "teen";

  const setAudience = (next: Audience) => {
    audience = next;
    try {
      mobileAds().setRequestConfiguration({
        // Children: child-directed treatment (COPPA), no personalised ads, no advertising ID use.
        tagForChildDirectedTreatment: next === "child",
        // Under the age of consent (GDPR-K): consent is not asked, ads stay non-personalised.
        tagForUnderAgeOfConsent: underAge(),
        maxAdContentRating: next === "child" ? MaxAdContentRating.G : next === "teen" ? MaxAdContentRating.T : MaxAdContentRating.MA,
      });
    } catch (error) {
      console.warn("[ads] request configuration failed", error);
    }
  };

  const preload = () => {
    if (!initialized) return;
    try {
      if (!interstitial.loaded) {
        diag.interstitial = "requested " + new Date().toLocaleTimeString();
        interstitial.load();
      }
      if (!rewarded.loaded) {
        diag.rewarded = "requested " + new Date().toLocaleTimeString();
        rewarded.load();
      }
    } catch {
      /* ignore: next attempt reloads */
    }
  };

  const readConsent = (info: any) => {
    diag.consent = `status=${info?.status ?? "?"} canRequestAds=${info?.canRequestAds} privacyOptions=${info?.privacyOptionsRequirementStatus ?? "?"}`;
    canRequest = Boolean(info?.canRequestAds);
    privacyRequired = info?.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus?.REQUIRED;
  };

  const gatherConsent = async () => {
    // Under the age of consent the form is not shown and ads stay non-personalised.
    const options = { tagForUnderAgeOfConsent: underAge() };
    try {
      if (typeof AdsConsent?.gatherConsent === "function") {
        readConsent(await AdsConsent.gatherConsent(options));
      } else {
        await AdsConsent.requestInfoUpdate(options);
        readConsent(await AdsConsent.loadAndShowConsentFormIfRequired());
      }
    } catch (error) {
      console.warn("[ads] consent flow failed", error);
      diag.consent = "ERROR " + errText(error);
      try {
        readConsent(await AdsConsent.getConsentInfo());
      } catch {
        canRequest = false;
      }
    }
  };

  // Consent, then the SDK. A start that failed (no network at launch, consent info unavailable)
  // is tried again the next time an ad is wanted instead of leaving ads off until a restart;
  // once started, a call reloads any ad that is missing (an earlier "no fill" is not final).
  const initialize = (): Promise<boolean> => {
    if (audience === null) {
      diag.sdk = "waiting for the age screen";
      return Promise.resolve(false);
    }
    if (initialized) {
      preload();
      return Promise.resolve(true);
    }
    if (!initializing) {
      initializing = (async () => {
        try {
          diag.sdk = "asking consent";
          await gatherConsent();
          if (!canRequest) {
            diag.sdk = "stopped: consent does not allow ad requests";
            return false;
          }
          diag.sdk = "initializing";
          await mobileAds().initialize();
          initialized = true;
          diag.sdk = "initialized";
          preload();
          return true;
        } catch (error) {
          console.warn("[ads] initialize failed", error);
          diag.sdk = "ERROR " + errText(error);
          return false;
        } finally {
          initializing = null;
        }
      })();
    }
    return initializing;
  };

  return {
    available: true,
    setAudience,
    initialize,

    canRequestAds: () => canRequest,
    privacyOptionsRequired: () => privacyRequired,

    async showPrivacyOptions() {
      try {
        readConsent(await AdsConsent.showPrivacyOptionsForm());
        if (canRequest && !initialized) await initialize();
      } catch (error) {
        console.warn("[ads] privacy options failed", error);
      }
    },

    diagnostics: () =>
      [
        `build: ${testMode ? "TEST ads" : "REAL ads"}${__DEV__ ? " (dev)" : ""}`,
        `interstitial unit: ${interstitialId}`,
        `rewarded unit: ${rewardedId}`,
        `age group: ${audience ?? "not chosen"}`,
        `SDK: ${diag.sdk}`,
        `consent: ${diag.consent}`,
        `interstitial: ${diag.interstitial}`,
        `rewarded: ${diag.rewarded}`,
      ].join("\n"),
    async openAdInspector() {
      await mobileAds().openAdInspector();
    },

    interstitialReady: () => initialized && !showing && Boolean(interstitial.loaded),

    showInterstitial() {
      if (!initialized || showing || !interstitial.loaded) {
        preload();
        return Promise.resolve(false);
      }
      showing = true;
      return new Promise<boolean>((resolve) => {
        let opened = false;
        let settled = false;
        const timers: ReturnType<typeof setTimeout>[] = [];
        const offs: (() => void)[] = [];
        const done = (ok: boolean) => {
          if (settled) return;
          settled = true;
          showing = false;
          timers.forEach(clearTimeout);
          offs.forEach((off) => off());
          interstitial = track(InterstitialAd.createForAdRequest(interstitialId, request), "interstitial");
          preload();
          resolve(ok);
        };
        offs.push(interstitial.addAdEventListener(AdEventType.OPENED, () => (opened = true)));
        offs.push(interstitial.addAdEventListener(AdEventType.CLOSED, () => done(opened)));
        offs.push(interstitial.addAdEventListener(AdEventType.ERROR, () => done(false)));
        timers.push(setTimeout(() => !opened && done(false), 5000));
        timers.push(setTimeout(() => done(opened), OPEN_WATCHDOG_MS));
        interstitial.show().catch(() => done(false));
      });
    },

    async showRewarded() {
      if (showing) return false;
      // The player asked for this ad: start the SDK now if the launch-time start failed.
      if (!(await initialize()) || showing) return false;
      showing = true;
      return new Promise<boolean>((resolve) => {
        let earned = false;
        let opened = false;
        let settled = false;
        const timers: ReturnType<typeof setTimeout>[] = [];
        const offs: (() => void)[] = [];
        const done = (ok: boolean) => {
          if (settled) return;
          settled = true;
          showing = false;
          timers.forEach(clearTimeout);
          offs.forEach((off) => off());
          rewarded = track(RewardedAd.createForAdRequest(rewardedId, request), "rewarded");
          preload();
          resolve(ok);
        };
        const show = () => rewarded.show().catch(() => done(false));
        offs.push(rewarded.addAdEventListener(RewardedAdEventType.LOADED, () => !opened && show()));
        offs.push(rewarded.addAdEventListener(AdEventType.OPENED, () => (opened = true)));
        offs.push(rewarded.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => (earned = true)));
        offs.push(rewarded.addAdEventListener(AdEventType.CLOSED, () => done(earned)));
        offs.push(rewarded.addAdEventListener(AdEventType.ERROR, () => done(false)));
        timers.push(setTimeout(() => !opened && done(false), LOAD_WAIT_MS));
        timers.push(setTimeout(() => done(earned), OPEN_WATCHDOG_MS));
        if (rewarded.loaded) show();
        else rewarded.load();
      });
    },
  };
}

export const ads: Ads = native ? buildAds() : noAds;
