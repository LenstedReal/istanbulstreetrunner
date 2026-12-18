// Progress that follows the account between phones: keys, coins spent and won,
// district progress and wardrobe. Pure functions, unit-tested in Node.
import { mergeProgress, parseProgress, type Progress } from "./progress";
import { parseWardrobe, type Wardrobe } from "./wardrobe";

export interface SaveData {
  v: 1;
  keys: number;
  coinsSpent: number;
  coinsBonus: number;
  progress: Progress;
  wardrobe: Wardrobe;
  best: number;
}

export function toSaveData(s: Omit<SaveData, "v">): SaveData {
  return { v: 1, ...s };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** Read a server save defensively; unknown or broken fields fall back to empty values. */
export function parseSaveData(raw: Record<string, unknown> | null | undefined): SaveData | null {
  if (!raw || typeof raw !== "object" || raw.v !== 1) return null;
  return {
    v: 1,
    keys: num(raw.keys),
    coinsSpent: num(raw.coinsSpent),
    coinsBonus: num(raw.coinsBonus),
    progress: parseProgress(JSON.stringify(raw.progress ?? null)),
    wardrobe: parseWardrobe(JSON.stringify(raw.wardrobe ?? null)),
    best: num(raw.best),
  };
}

/**
 * Combine the phone's data with a newer server save.
 * `localSynced` is false on a phone that never uploaded (fresh install or a
 * transfer): then nothing on either side is lost (max/union). Otherwise the
 * server copy wins for keys and equipped clothes, and monotonic values keep the max.
 */
export function mergeSave(local: SaveData, remote: SaveData, localSynced: boolean): SaveData {
  const owned = Array.from(new Set([...local.wardrobe.owned, ...remote.wardrobe.owned]));
  const equipped = localSynced ? remote.wardrobe : local.wardrobe;
  return {
    v: 1,
    keys: localSynced ? remote.keys : Math.max(local.keys, remote.keys),
    coinsSpent: Math.max(local.coinsSpent, remote.coinsSpent),
    coinsBonus: Math.max(local.coinsBonus, remote.coinsBonus),
    progress: mergeProgress(localSynced ? remote.progress : local.progress, localSynced ? local.progress : remote.progress),
    wardrobe: parseWardrobe(JSON.stringify({ ...equipped, owned })),
    best: Math.max(local.best, remote.best),
  };
}

/** Coins the player can spend in the shop. */
export function coinBalance(totalCoins: number, coinsBonus: number, coinsSpent: number): number {
  return Math.max(0, totalCoins + coinsBonus - coinsSpent);
}

/**
 * Coins earned in runs after signing in. The cloud save holds what was spent and the bonus
 * coins, while the run coins live in the account on the server (total_coins). Without them a
 * reinstalled game would start at 0 and owe everything it had spent. The phone may know a few
 * runs the server has not counted yet, so the larger of the two is kept.
 */
export function runCoinsAfterSignIn(local: number, server: number): number {
  const s = Number.isFinite(server) && server > 0 ? Math.floor(server) : 0;
  return Math.max(Number.isFinite(local) && local > 0 ? local : 0, s);
}

// ----------------------------------------------------------------- run queue
export interface PendingRun {
  /** Local id of the finished run (the server run id, or "local-<time>" before it has one). */
  key?: string;
  /**
   * Server run session. null: the run was played before the server woke up; a session is
   * requested later and the run is sent once the server clock covers the run's duration.
   */
  runId: string | null;
  /** When the session was received (or, without one, when the run ended). */
  at: number;
  /** Not sent before this time, so the server never sees a run longer than its session. */
  notBefore?: number;
  /** How many times the run already got a fresh session after its session was lost (3.0.1). */
  resessions?: number;
  body: {
    score: number;
    coins: number;
    distance: number;
    duration_ms: number;
    revives: number;
    district?: string | null;
    stats?: Record<string, number>;
  };
}

export const PENDING_MAX = 5;
/** Server run sessions expire after 3 hours. */
export const PENDING_MAX_AGE_MS = 3 * 60 * 60 * 1000;
/** A run that never had a session is kept a day (it gets a fresh session when the server answers). */
export const LOCAL_RUN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/**
 * The server accepts a run when its duration is at most the session's age plus 5 s.
 * The client measures the session's age from when the answer arrived (later than the
 * server's start), so sending at duration - 3 s keeps at least 2 s in hand.
 */
export const SUBMIT_MARGIN_MS = 3000;

export function pendingKey(p: Pick<PendingRun, "key" | "runId" | "at">): string {
  return p.key ?? p.runId ?? `local-${p.at}`;
}

/** Earliest time a run of `durationMs` may be sent on a session received at `sessionAt`. */
export function earliestSubmit(sessionAt: number, durationMs: number): number {
  return sessionAt + Math.max(0, (Number.isFinite(durationMs) ? durationMs : 0) - SUBMIT_MARGIN_MS);
}

export function parsePending(raw: string | null | undefined, now: number): PendingRun[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as PendingRun[];
    if (!Array.isArray(list)) return [];
    return list
      .filter((p) => {
        if (!p || typeof p.at !== "number" || !p.body || typeof p.body.duration_ms !== "number") return false;
        if (typeof p.runId === "string") return now - p.at < PENDING_MAX_AGE_MS;
        return p.runId === null && now - p.at < LOCAL_RUN_MAX_AGE_MS;
      })
      .map((p) => ({ ...p, key: pendingKey(p) }))
      .slice(-PENDING_MAX);
  } catch {
    return [];
  }
}

export function enqueue(list: PendingRun[], run: PendingRun): PendingRun[] {
  const key = pendingKey(run);
  return [...list.filter((p) => pendingKey(p) !== key), { ...run, key }].slice(-PENDING_MAX);
}

/** The run gets a server session received at `at`; it is due once the session covers its duration. */
export function withSession(p: PendingRun, runId: string, at: number): PendingRun {
  return { ...p, key: pendingKey(p), runId, at, notBefore: earliestSubmit(at, p.body.duration_ms) };
}

/** Runs that can be sent now. */
export function duePending(list: PendingRun[], now: number): PendingRun[] {
  return list.filter((p) => p.runId !== null && (p.notBefore ?? 0) <= now);
}

/** Milliseconds until the next run with a session becomes due (null: none waiting). */
export function nextDueIn(list: PendingRun[], now: number): number | null {
  let best: number | null = null;
  for (const p of list) {
    if (p.runId === null) continue;
    const wait = Math.max(0, (p.notBefore ?? 0) - now);
    if (best === null || wait < best) best = wait;
  }
  return best;
}

/**
 * What to do with a run the server answered with an error (3.0.1).
 * - "retry": no answer / server error: kept and sent again later.
 * - "later": not checkable yet (425) or too many requests (429): kept, sent again in a moment.
 * - "resession": the run's server session is unknown or no longer usable (404, 410) or the
 *   sign-in was refused (401, 403): kept without a session; it gets a fresh one and, like any
 *   run that started before its session, is only sent once that session covers the whole run,
 *   so every server check still applies.
 * - "done": the server already holds this run (409).
 * - "reject": the server refused the run itself (400, 422…): not ranked.
 */
export type FinishFailure = "retry" | "later" | "resession" | "done" | "reject";

export function finishFailure(status: number): FinishFailure {
  if (status === 0 || status === 408 || status >= 500) return "retry";
  if (status === 425 || status === 429) return "later";
  if (status === 401 || status === 403 || status === 404 || status === 410) return "resession";
  if (status === 409) return "done";
  return "reject";
}

/** Delay before a "later" run is sent again: a little for 425, a minute for rate limiting. */
export function laterDelayMs(status: number): number {
  return status === 429 ? 60_000 : 15_000;
}

export const MAX_RESESSIONS = 2;

/**
 * The same run without its server session: it gets a fresh one (see `withSession`).
 * Null when it already had MAX_RESESSIONS fresh sessions (then it is not ranked).
 */
export function withoutSession(p: PendingRun, now: number): PendingRun | null {
  const resessions = (p.resessions ?? 0) + 1;
  if (resessions > MAX_RESESSIONS) return null;
  return { ...p, key: pendingKey(p), runId: null, at: now, notBefore: undefined, resessions };
}
