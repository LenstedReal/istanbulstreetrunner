import type { Audience } from "@/src/age-logic";

export type { Audience } from "@/src/age-logic";

export interface Ads {
  /** True when a native ad SDK is available (development/production build). */
  readonly available: boolean;
  /** Must be called before initialize(): children get child-directed, non-personalised ads with
   *  no advertising ID; teens non-personalised ads. 3.0.1: every ad is "G"-rated (the game is 3+). */
  setAudience: (audience: Audience) => void;
  /** Gathers consent (UMP) first; initialises the SDK only if ads may be requested. Does nothing
   *  until setAudience() has run, so no ad request leaves the phone before the age is known. */
  initialize: () => Promise<boolean>;
  /** Consent allows requesting ads (false until initialize() has run). */
  canRequestAds: () => boolean;
  /** 3.0.0: Google's consent service could not be reached at all (no answer, not a "no"). */
  consentUnavailable?: () => boolean;
  /** Show the "ad privacy options" entry in Settings (EEA/UK/CH and similar). */
  privacyOptionsRequired: () => boolean;
  showPrivacyOptions: () => Promise<void>;
  /** An interstitial is loaded and can be shown immediately. */
  interstitialReady: () => boolean;
  /** Shows a loaded interstitial; resolves false at once when none is loaded. */
  showInterstitial: () => Promise<boolean>;
  /** Resolves true if the user earned the reward. */
  showRewarded: () => Promise<boolean>;
  /** 3.0.1: what consent, the SDK and each AdMob unit last reported (kept in memory only). */
  diagnostics?: () => string;
  /** 3.0.1: Google's Ad Inspector; opens only on test devices registered in AdMob. */
  openAdInspector?: () => Promise<void>;
}

// Web preview: no ads. Callers treat `available === false` as "skip the ad".
export const ads: Ads = {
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
