// 3.0.0: display refresh rate (Android). The native side is the local Expo module in
// modules/isr-display. Many 90/120 Hz phones run apps at 60 Hz unless the window asks for a
// faster display mode, so the 90 FPS setting needs this to have any effect.
// Every call resolves (never throws); without the module the game simply keeps the system rate.
import { Platform } from "react-native";

interface NativeDisplay {
  refreshRates(): Promise<number[]>;
  preferRefreshRate(hz: number): Promise<number>;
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
 * Ask for a display mode that fits the FPS setting: 90 asks for the slowest mode of 90 Hz or
 * more; 30 and 60 give the choice back to the system (no extra battery use).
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
