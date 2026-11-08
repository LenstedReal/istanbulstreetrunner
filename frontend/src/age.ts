import { useSyncExternalStore } from "react";

import { parseAudience, type Audience } from "@/src/age-logic";
import { storage } from "@/src/utils/storage";

export type { Audience } from "@/src/age-logic";

const KEY = "age_group";

/** "loading" until the stored answer is read, "unset" until the age screen is answered. */
export type AudienceState = Audience | "unset" | "loading";

let current: AudienceState = "loading";
let loading: Promise<AudienceState> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function loadAudience(): Promise<AudienceState> {
  if (current !== "loading") return Promise.resolve(current);
  if (!loading) {
    loading = (async () => {
      let next: AudienceState = "unset";
      try {
        next = parseAudience(await storage.getItem(KEY, null)) ?? "unset";
      } catch {
        next = "unset";
      }
      // A save that landed while reading wins.
      if (current === "loading") {
        current = next;
        emit();
      }
      return current;
    })();
  }
  return loading;
}

/** Stored once; the age screen is not shown again on this phone. */
export async function saveAudience(audience: Audience): Promise<void> {
  current = audience;
  emit();
  await storage.setItem(KEY, audience);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  void loadAudience(); // any screen that asks gets the stored answer, whichever mounts first
  return () => listeners.delete(l);
};

export function useAudience(): AudienceState {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

/** The answered group, or null while loading / unanswered. */
export const knownAudience = (s: AudienceState): Audience | null => (s === "loading" || s === "unset" ? null : s);
