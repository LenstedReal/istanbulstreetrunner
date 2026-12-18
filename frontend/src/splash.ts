import * as SplashScreen from "expo-splash-screen";

let hidden = false;

/**
 * 3.0.1: the native launch screen is plain black and stays up until the LenstedReal brand film is
 * actually on screen, so nothing (no small icon, no half-built scene) shows before the film.
 * Safe to call many times; only the first call hides it.
 */
export function hideSplash() {
  if (hidden) return;
  hidden = true;
  SplashScreen.hideAsync().catch(() => undefined);
}
