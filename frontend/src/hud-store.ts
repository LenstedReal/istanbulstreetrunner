import { useSyncExternalStore } from "react";

import type { HudState } from "@/src/game/engine";

export const EMPTY_HUD: HudState = { score: 0, coins: 0, keys: 0, multiplier: 1, distance: 0, speedKmh: 0, powerup: null, shield: false, stumble: 0 };

/**
 * 3.0.1: the run HUD lives outside React state. The engine reports it about 12 times a second;
 * keeping it in the game screen's state re-rendered the whole screen each time on the JS thread,
 * which is also where the 3D frames are drawn. Now only the HUD itself re-renders.
 */
let current: HudState = EMPTY_HUD;
const listeners = new Set<() => void>();

export const hudStore = {
  get: (): HudState => current,
  set(next: HudState) {
    current = next;
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** The current HUD; re-renders only the component that uses it. */
export function useHudState(): HudState {
  return useSyncExternalStore(hudStore.subscribe, hudStore.get, hudStore.get);
}
