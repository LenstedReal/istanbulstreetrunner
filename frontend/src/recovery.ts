// Account recovery code (2.0.3). A permanent code the player writes down: after the game is
// uninstalled or the phone is lost, Settings → Account → "Enter code" brings the account back.
// The 24-hour transfer code still exists for moving between two phones the player holds.
// Pure rules only (unit-tested); storage and API calls live in profile.tsx.

export const RECOVERY_LEN = 16;
export const TRANSFER_LEN = 12;
/** First reminder after the 2nd finished run: early, but not in the middle of the first try. */
export const RECOVERY_FIRST_AT = 2;
/** "Remind me later": again after 5 more runs; after the 3rd "later" only every 20 runs. */
export const RECOVERY_AGAIN_AFTER = 5;
export const RECOVERY_SLOW_AFTER = 3;
export const RECOVERY_SLOW_EVERY = 20;

export type CodeKind = "transfer" | "recovery";

/** Upper-case letters and digits only, the way the server compares codes. */
export const normalizeCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** A 12-character transfer code, a 16-character recovery code, or neither (yet). */
export function codeKind(raw: string): CodeKind | null {
  const n = normalizeCode(raw).length;
  return n === RECOVERY_LEN ? "recovery" : n === TRANSFER_LEN ? "transfer" : null;
}

/** Code characters, the server's CODE_ALPHABET: never 0, 1, I or O, which keeps most words out. */
const CODE_CHAR = "[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]";
const isCodeWord = (w: string) => new RegExp(`^${CODE_CHAR}+$`).test(w);
/** XXXX-XXXX-XXXX-XXXX (or XXXX-XXXX-XXXX) standing on its own, the way the game shows and shares codes. */
const dashed = (groups: number) => new RegExp(`(?:^|[^A-Z0-9])(${CODE_CHAR}{4}(?:-${CODE_CHAR}{4}){${groups - 1}})(?![A-Z0-9-])`);

/**
 * The code inside pasted text, e.g. the shared message "… recovery code: ABCD-EFGH-JKLM-NPQR …"
 * or a note "kod: abcd efgh jklm npqr". A recovery code is looked for first; with `transfer`
 * a 12-character transfer code too. Null when the text holds no code.
 */
export function findCode(text: string, transfer = true): string | null {
  const up = text.toUpperCase();
  const words = up.split(/[^A-Z0-9]+/).filter(Boolean);
  for (const len of transfer ? [RECOVERY_LEN, TRANSFER_LEN] : [RECOVERY_LEN]) {
    const groups = len / 4;
    const m = dashed(groups).exec(up);
    if (m) return m[1].replace(/-/g, "");
    for (let i = 0; i + groups <= words.length; i++) {
      const run = words.slice(i, i + groups);
      if (run.every((w) => w.length === 4 && isCodeWord(w))) return run.join("");
    }
    const block = words.find((w) => w.length === len && isCodeWord(w));
    if (block) return block;
  }
  return null;
}

/** XXXX-XXXX-XXXX(-XXXX) while the player types or pastes. */
export function formatCode(raw: string): string {
  // Typing past the end of a full code only cuts it.
  const typedPast = /^[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3}./.test(raw.toUpperCase());
  // A pasted message (anything but letters, digits, spaces and dashes) or a note longer than
  // a code: take the code out of it instead of reading the words as code characters.
  const message = /[^A-Za-z0-9 -]/.test(raw);
  const tooLong = normalizeCode(raw).length > RECOVERY_LEN;
  const found = typedPast ? null : message ? findCode(raw) : tooLong ? findCode(raw, false) : null;
  return (found ?? normalizeCode(raw)).slice(0, RECOVERY_LEN).replace(/(.{4})(?=.)/g, "$1-");
}

/** The code is stored on the phone together with the account it belongs to. */
export function packStoredCode(playerId: string, code: string): string {
  return `${playerId}|${formatCode(code)}`;
}

export function unpackStoredCode(raw: unknown, playerId: string | null): string | null {
  if (typeof raw !== "string" || !playerId) return null;
  const [pid, code] = raw.split("|");
  return pid === playerId && codeKind(code ?? "") === "recovery" ? code : null;
}

/** When to remind the player to write the code down. `noted` is the account it was confirmed for. */
export interface RecoveryNag {
  runs: number;
  next: number;
  asks: number;
  noted: string | null;
}

export const DEFAULT_NAG: RecoveryNag = { runs: 0, next: RECOVERY_FIRST_AT, asks: 0, noted: null };

export function parseNag(raw: string | null | undefined): RecoveryNag {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<RecoveryNag> | null;
    if (!v) return { ...DEFAULT_NAG };
    const n = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : d);
    return { runs: n(v.runs, 0), next: n(v.next, RECOVERY_FIRST_AT), asks: n(v.asks, 0), noted: typeof v.noted === "string" && v.noted ? v.noted : null };
  } catch {
    return { ...DEFAULT_NAG };
  }
}

export const nagAfterRun = (s: RecoveryNag): RecoveryNag => ({ ...s, runs: s.runs + 1 });

/** Due when this account's code was not confirmed as written down and enough runs passed. */
export const nagDue = (s: RecoveryNag, playerId: string | null) => Boolean(playerId) && s.noted !== playerId && s.runs >= s.next;

export function nagLater(s: RecoveryNag): RecoveryNag {
  const asks = s.asks + 1;
  return { ...s, asks, next: s.runs + (asks >= RECOVERY_SLOW_AFTER ? RECOVERY_SLOW_EVERY : RECOVERY_AGAIN_AFTER) };
}

export const nagNoted = (s: RecoveryNag, playerId: string | null): RecoveryNag => ({ ...s, noted: playerId });

/** A new code must be written down again: remind at the next game over. */
export const nagRenewed = (s: RecoveryNag): RecoveryNag => ({ ...s, noted: null, next: s.runs + 1 });
