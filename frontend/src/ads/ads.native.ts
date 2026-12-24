import { setImmersive } from "@/src/display";
import { Platform } from "react-native";

import type { Ads, Audience } from "./ads.web";
import { inmobi } from "./inmobi";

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
  const { AdEventType, AdsConsent, AdsConsentPrivacyOptionsRequirementStatus, AdsConsentStatus, InterstitialAd, MaxAdContentRating, RewardedAd, RewardedAdEventType, TestIds, default: mobileAds } = native;

  const prodInterstitial = Platform.OS === "ios" ? process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL : process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL;
  const prodRewarded = Platform.OS === "ios" ? process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED : process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED;
  // Google test units in development builds and while EXPO_PUBLIC_ADS_TEST_MODE=1 (before the
  // Play release); the publisher's units only in release builds with test mode off.
  const testMode = __DEV__ || process.env.EXPO_PUBLIC_ADS_TEST_MODE === "1";
  const interstitialId = testMode || !prodInterstitial ? TestIds.INTERSTITIAL : prodInterstitial;
  const rewardedId = testMode || !prodRewarded ? TestIds.REWARDED : prodRewarded;

  // Personalisation follows the UMP/TCF consent signal the SDK reads itself.
  const request = {};
  // 3.0.1: the last answer of each step, shown in Settings (tap the version 7 times). Never sent anywhere.
  const diag = { sdk: "not started", consent: "not asked", interstitial: "not requested", rewarded: "not requested" };
  const errText = (e: any) => `${e?.code ?? ""} ${e?.message ?? String(e)}`.trim();
  const track = (ad: any, key: "interstitial" | "rewarded") => {
    ad.addAdEventListener(key === "rewarded" ? RewardedAdEventType.LOADED : AdEventType.LOADED, () => (diag[key] = "loaded"));
    ad.addAdEventListener(AdEventType.ERROR, (e: any) => (diag[key] = `error: ${errText(e)}`));
    return ad;
  };
  const newInterstitial = () => track(InterstitialAd.createForAdRequest(interstitialId, request), "interstitial");
  const newRewarded = () => track(RewardedAd.createForAdRequest(rewardedId, request), "rewarded");
  let interstitial = newInterstitial();
  let rewarded = newRewarded();
  let initialized = false;
  let initializing: Promise<boolean> | null = null;
  let canRequest = false;
  let privacyRequired = false;
  // True only when the consent service gave no answer at all (e.g. the AdMob account cannot
  // serve the consent message). A real "no" from the player never sets it.
  let consentUnavailable = false;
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
        // 3.0.1: the game is for everyone (3+), so every player only gets ads for general audiences.
        maxAdContentRating: MaxAdContentRating.G,
      });
    } catch (error) {
      console.warn("[ads] request configuration failed", error);
    }
  };

  const preload = () => {
    if (!initialized) return;
    try {
      if (!interstitial.loaded) {
        diag.interstitial = "requested";
        interstitial.load();
      }
      if (!rewarded.loaded) {
        diag.rewarded = "requested";
        rewarded.load();
      }
    } catch {
      /* ignore: next attempt reloads */
    }
  };

  const readConsent = (info: any) => {
    consentUnavailable = false;
    canRequest = Boolean(info?.canRequestAds);
    diag.consent = `${info?.status ?? "?"}, can request ads: ${canRequest ? "yes" : "no"}`;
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
      const reason = errText(error);
      try {
        const info = await AdsConsent.getConsentInfo();
        readConsent(info);
        // Status still unknown after a failed flow: the service never answered. "Required" (the
        // player has not answered yet) is not the same and keeps every ad off.
        if (!canRequest && AdsConsentStatus && info?.status === AdsConsentStatus.UNKNOWN) consentUnavailable = true;
      } catch {
        canRequest = false;
        consentUnavailable = true;
      }
      diag.consent = `error: ${reason} (can request ads: ${canRequest ? "yes" : "no"})`;
    }
  };

  // Consent, then the SDK. A start that failed (no network at launch, consent info unavailable)
  // is tried again the next time an ad is wanted instead of leaving ads off until a restart;
  // once started, a call reloads any ad that is missing (an earlier "no fill" is not final).
  const initialize = (): Promise<boolean> => {
    if (audience === null) return Promise.resolve(false);
    if (initialized) {
      preload();
      return Promise.resolve(true);
    }
    if (!initializing) {
      initializing = (async () => {
        try {
          await gatherConsent();
          if (!canRequest) {
            diag.sdk = "stopped: no permission to request ads";
            return false;
          }
          await mobileAds().initialize();
          initialized = true;
          diag.sdk = "initialized";
          preload();
          return true;
        } catch (error) {
          console.warn("[ads] initialize failed", error);
          diag.sdk = `error: ${errText(error)}`;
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

    diagnostics: () =>
      [
        `build: ${testMode ? "TEST ads" : "REAL ads"}`,
        `age group: ${audience ?? "not chosen"}`,
        `Google consent: ${diag.consent}`,
        `AdMob SDK: ${diag.sdk}`,
        `AdMob interstitial: ${diag.interstitial}`,
        `AdMob rewarded: ${diag.rewarded}`,
      ].join("\n"),
    async openAdInspector() {
      await mobileAds().openAdInspector();
    },

    canRequestAds: () => canRequest,
    consentUnavailable: () => consentUnavailable,
    privacyOptionsRequired: () => privacyRequired,

    async showPrivacyOptions() {
      try {
        readConsent(await AdsConsent.showPrivacyOptionsForm());
        if (canRequest && !initialized) await initialize();
      } catch (error) {
        console.warn("[ads] privacy options failed", error);
      }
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
          interstitial = newInterstitial();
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
          rewarded = newRewarded();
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
        else {
          diag.rewarded = "requested";
          rewarded.load();
        }
      });
    },
  };
}

const admob: Ads = native ? buildAds() : noAds;

const INMOBI_REWARDED_WAIT_MS = 5000; // the player is waiting: then AdMob gets its own chance
const INMOBI_BACKGROUND_WAIT_MS = 30_000;

/**
 * 3.0.0: InMobi first, AdMob as the fallback. Consent (Google UMP, TCF) and the age settings are
 * gathered once through the AdMob module and apply to both; InMobi reads the TCF/GPP consent
 * from the consent platform itself and runs age-restricted (no device ids) for children and
 * teens. Without InMobi ids (or in a plain test build) this is exactly the AdMob-only behaviour.
 */
function withInMobi(fallback: Ads): Ads {
  if (!fallback.available) return fallback;
  if (!inmobi.configured) return { ...fallback, diagnostics: () => `${fallback.diagnostics?.() ?? ""}\n${inmobi.status()}` };
  let showing = false;
  let inmobiStarted = false;
  const preloadInMobi = () => {
    if (!inmobi.ready("interstitial")) void inmobi.load("interstitial", INMOBI_BACKGROUND_WAIT_MS);
    if (!inmobi.ready("rewarded")) void inmobi.load("rewarded", INMOBI_BACKGROUND_WAIT_MS);
  };

  const initialize = async (): Promise<boolean> => {
    const admobOk = await fallback.initialize(); // asks for consent first (and needs the age)
    // A "no" from the player stops every ad. When Google's consent service gives no answer at all
    // (it depends on the AdMob account), InMobi still runs: it finds EEA/UK traffic itself and
    // serves no personalised ads there without a consent signal; children stay age-restricted.
    if (!fallback.canRequestAds() && !fallback.consentUnavailable?.()) return false;
    const inmobiOk = await inmobi.initialize();
    inmobiStarted = inmobiOk;
    if (inmobiOk) preloadInMobi();
    return inmobiOk || admobOk;
  };

  async function showInterstitialAd(): Promise<boolean> {
    if (showing) return false;
    if (inmobi.ready("interstitial")) {
      showing = true;
      try {
        const shown = await inmobi.show("interstitial");
        if (shown.displayed) return true;
      } finally {
        showing = false;
        preloadInMobi();
      }
    } else {
      preloadInMobi();
    }
    return fallback.showInterstitial();
  }

  async function showRewardedAd(): Promise<boolean> {
    if (showing) return false;
    // The player asked for this ad: start everything now if the launch-time start failed.
    if (!(await initialize())) return false;
    showing = true;
    try {
      const loaded = inmobi.ready("rewarded") || (await inmobi.load("rewarded", INMOBI_REWARDED_WAIT_MS));
      if (loaded) {
        const shown = await inmobi.show("rewarded");
        // Watched (or skipped) an InMobi ad: that is the answer, no second ad on top of it.
        if (shown.displayed) return shown.rewarded;
      }
    } finally {
      showing = false;
      preloadInMobi();
    }
    return fallback.showRewarded();
  }

  // A full-screen ad can bring the status and navigation bars back; hide them again after it.
  const afterAd = <T,>(p: Promise<T>): Promise<T> =>
    p.finally(() => {
      void setImmersive(true);
    });

  return {
    available: true,
    setAudience(audience: Audience) {
      fallback.setAudience(audience);
      inmobi.setAgeRestricted(audience === "child" || audience === "teen");
    },
    initialize,
    // True when either network may serve: AdMob with consent, or InMobi started without a consent answer.
    canRequestAds: () => fallback.canRequestAds() || inmobiStarted,
    privacyOptionsRequired: () => fallback.privacyOptionsRequired(),
    showPrivacyOptions: () => fallback.showPrivacyOptions(),
    diagnostics: () => `${fallback.diagnostics?.() ?? ""}\n${inmobi.status()}`,
    openAdInspector: async () => fallback.openAdInspector?.(),

    interstitialReady: () => !showing && (inmobi.ready("interstitial") || fallback.interstitialReady()),

    showInterstitial: () => afterAd(showInterstitialAd()),
    showRewarded: () => afterAd(showRewardedAd()),
  };

}

export const ads: Ads = withInMobi(admob);
