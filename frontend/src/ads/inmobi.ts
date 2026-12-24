// 3.0.0: InMobi, the primary ad network (Android). The native side is the local Expo module
// in modules/isr-inmobi. Every call resolves (never throws); a missing module, missing ids or a
// failed load simply mean "no InMobi ad", and the caller falls back to AdMob.
import { Platform } from "react-native";

type Kind = "rewarded" | "interstitial";

interface NativeInMobi {
  initialize(accountId: string, ageRestricted: boolean): Promise<boolean>;
  isReady(kind: Kind): boolean;
  load(kind: Kind, placementId: string): Promise<boolean>;
  show(kind: Kind): Promise<{ displayed: boolean; rewarded: boolean }>;
  status?(): string;
}

let native: NativeInMobi | null = null;
try {
  if (Platform.OS === "android") {
    type Loader = { requireOptionalNativeModule?: (name: string) => unknown };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require("expo-modules-core") as Loader;
    native = (core.requireOptionalNativeModule?.("IsrInMobi") as NativeInMobi | null | undefined) ?? null;
  }
} catch {
  native = null;
}

const ACCOUNT = process.env.EXPO_PUBLIC_INMOBI_ACCOUNT_ID?.trim() ?? "";
const PLACEMENTS: Record<Kind, string> = {
  rewarded: process.env.EXPO_PUBLIC_INMOBI_REWARDED?.trim() ?? "",
  interstitial: process.env.EXPO_PUBLIC_INMOBI_INTERSTITIAL?.trim() ?? "",
};
// Test builds keep to Google test ads unless InMobi was allowed there on purpose (placements in
// InMobi test mode), so a tester never produces real InMobi impressions or clicks.
const TEST_BUILD = __DEV__ || process.env.EXPO_PUBLIC_ADS_TEST_MODE === "1";
const ALLOWED = !TEST_BUILD || process.env.EXPO_PUBLIC_INMOBI_IN_TEST === "1";

const LOAD_TIMEOUT_MS = 8000;

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

let initialized = false;
let initializing: Promise<boolean> | null = null;
let ageRestricted = true;

export const inmobi = {
  /** Module present, ids set, and allowed in this kind of build. */
  configured: Boolean(native) && ALLOWED && /^\S+$/.test(ACCOUNT) && /^\d+$/.test(PLACEMENTS.rewarded) && /^\d+$/.test(PLACEMENTS.interstitial),

  /** 3.0.1: what the InMobi SDK and each placement last answered (shown in Settings, never sent). */
  status(): string {
    if (!native) return "InMobi: module missing";
    if (!inmobi.configured) return "InMobi: off (ids missing or test build)";
    try {
      return native.status?.() ?? "InMobi: no status";
    } catch {
      return "InMobi: no status";
    }
  },

  /** Children and teens: InMobi sends no device identifiers (age-restricted mode). */
  setAgeRestricted(restricted: boolean) {
    ageRestricted = restricted;
    if (initialized && native) void native.initialize(ACCOUNT, ageRestricted).catch(() => false);
  },

  initialize(): Promise<boolean> {
    if (!inmobi.configured || !native) return Promise.resolve(false);
    if (initialized) return Promise.resolve(true);
    if (!initializing) {
      const mod = native;
      initializing = withTimeout(mod.initialize(ACCOUNT, ageRestricted), 15_000, false).then((ok) => {
        initialized = ok;
        initializing = null;
        return ok;
      });
    }
    return initializing;
  },

  ready(kind: Kind): boolean {
    if (!initialized || !native) return false;
    try {
      return native.isReady(kind);
    } catch {
      return false;
    }
  },

  /** Starts (or joins) a load; true once an ad is ready. */
  load(kind: Kind, waitMs = LOAD_TIMEOUT_MS): Promise<boolean> {
    if (!initialized || !native) return Promise.resolve(false);
    return withTimeout(native.load(kind, PLACEMENTS[kind]), waitMs, false);
  },

  /** displayed: the ad was on screen; rewarded: the reward callback came (rewarded only). */
  async show(kind: Kind): Promise<{ displayed: boolean; rewarded: boolean }> {
    if (!inmobi.ready(kind) || !native) return { displayed: false, rewarded: false };
    try {
      // An opened ad that never reports its end still settles (same watchdog as AdMob's).
      return await withTimeout(native.show(kind), 120_000, { displayed: true, rewarded: false });
    } catch {
      return { displayed: false, rewarded: false };
    }
  },
};
