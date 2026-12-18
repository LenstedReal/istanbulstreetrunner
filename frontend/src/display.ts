// 3.0.0: display refresh rate (Android). The native side is the local Expo module in
// modules/isr-display. Many 90/120 Hz phones run apps at 60 Hz unless the window asks for a
// faster display mode, so the 90 FPS setting needs this to have any effect.
// Every call resolves (never throws); without the module the game simply keeps the system rate.
import { Platform } from "react-native";

interface NativeDisplay {
  refreshRates(): Promise<number[]>;
  preferRefreshRate(hz: number): Promise<number>;
  setImmersive?(on: boolean): Promise<boolean>;
}

let native: NativeDisplay | null = null;
try {
  if (Platform.OS === "android") {
    type Loader = { requireOptionalNativeModule?: (name: string) => unknown };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require("expo-modules-core") as Loader;
    native = (core.requireOptionalNativeModule?.("IsrDisplay") as NativeDisplay | null | undefined) ?? null;
  }
} catch {
  native = null;
}

let cachedMax: number | null = null;
let cachedRates: number[] | null = null;

/** Refresh rates of the screen at its current resolution (empty if unknown). */
export async function refreshRates(): Promise<number[]> {
  if (cachedRates) return cachedRates;
  if (!native) return [];
  try {
    const rates = await native.refreshRates();
    cachedRates = Array.isArray(rates) ? rates.filter((r) => typeof r === "number" && r > 0 && r < 500) : [];
  } catch {
    cachedRates = [];
  }
  return cachedRates;
}

/**
 * 3.0.1: can the screen run a mode at `hz` (within 2 Hz)? null when unknown (no native module
 * or no list), so the UI does not warn without a reason.
 */
export async function supportsRate(hz: number): Promise<boolean | null> {
  const rates = await refreshRates();
  if (!rates.length) return null;
  return rates.some((r) => Math.abs(r - hz) <= 2);
}

/** Fastest refresh rate of the screen at its current resolution, 0 if unknown. */
export async function maxRefreshRate(): Promise<number> {
  if (cachedMax !== null) return cachedMax;
  if (!native) return 0;
  try {
    const rates = await native.refreshRates();
    const max = Array.isArray(rates) && rates.length ? Math.max(...rates.filter((r) => typeof r === "number" && r > 0 && r < 500)) : 0;
    cachedMax = Number.isFinite(max) && max > 0 ? max : 0;
  } catch {
    cachedMax = 0;
  }
  return cachedMax;
}

/**
 * Ask for a display mode that fits the FPS setting: 90 asks for a 90 Hz mode (only if the screen
 * has one); 30 and 60 give the choice back to the system (no extra battery use).
 * Returns the refresh rate asked for (0 = the system decides).
 */
export async function applyFpsToDisplay(fps: number): Promise<number> {
  if (!native) return 0;
  try {
    const hz = await native.preferRefreshRate(fps > 60 ? fps : 0);
    return typeof hz === "number" && hz > 0 ? hz : 0;
  } catch {
    return 0;
  }
}

/**
 * 3.0.0 (17): full-screen game on Android: hides the status bar and the navigation bar (a swipe
 * from the edge shows them briefly). Android shows them again after some system dialogs and
 * full-screen ads, so the app calls this again whenever it comes back to the foreground.
 */
export async function setImmersive(on: boolean): Promise<void> {
  if (!native?.setImmersive) return;
  try {
    await native.setImmersive(on);
  } catch {
    // never let the bars break the game
  }
}
