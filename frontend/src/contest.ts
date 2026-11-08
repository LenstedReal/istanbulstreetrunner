// Launch contest (2.0.6): the card above the world leaderboard. Pure helpers so the unit
// tests can run them; the screen only formats what comes out of here.
import type { ContestOut } from "@/src/api";
import { LEGAL_BASE_URL } from "@/src/legal/base";

/** The rules page on the game site (Turkish, with an English summary). */
export const CONTEST_RULES_URL = `${LEGAL_BASE_URL}/yarisma.html`;

/** Share of the goal reached, 0..1, for the green progress line. */
export function contestProgress(count: number, goal: number): number {
  if (!Number.isFinite(count) || !Number.isFinite(goal) || goal <= 0) return 0;
  return Math.max(0, Math.min(1, count / goal));
}

export type ContestState =
  | { kind: "before"; remaining: number }
  | { kind: "live"; endsAt: number | null }
  | { kind: "ended"; endsAt: number | null };

/** What the card says. The server decides the phase; this only reads it safely. */
export function contestState(info: Pick<ContestOut, "phase" | "count" | "goal" | "ends_at">): ContestState {
  const endsMs = info.ends_at ? Date.parse(info.ends_at) : NaN;
  const endsAt = Number.isFinite(endsMs) ? endsMs : null;
  if (info.phase === "ended") return { kind: "ended", endsAt };
  if (info.phase === "live") return { kind: "live", endsAt };
  return { kind: "before", remaining: Math.max(0, info.goal - info.count) };
}
