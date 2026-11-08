// Launch contest (2.0.6): the card above the world leaderboard. Pure helpers so the unit
// tests can run them; the screen only formats what comes out of here.
import type { ContestOut, ContestWinner } from "@/src/api";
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

/** How long after the end the winner still sees the claim panel (the rules give 14 days to write). */
export const WINNER_PANEL_DAYS = 30;

/** Whether the contest shows at all. After the announced end the card and the tab vanish
 *  for everyone (the game looks like it did before the contest); only the winner keeps a
 *  small claim panel for a while. Unknown data (still loading) counts as visible so the
 *  tab does not flicker in the usual, running case. */
export function contestVisible(info: Pick<ContestOut, "enabled" | "phase" | "ends_at" | "winner"> | undefined, now = Date.now()): boolean {
  if (!info) return true;
  if (!info.enabled) return false;
  if (info.phase !== "ended") return true;
  if (!info.winner?.is_me) return false;
  const endsMs = info.ends_at ? Date.parse(info.ends_at) : NaN;
  return !Number.isFinite(endsMs) || now < endsMs + WINNER_PANEL_DAYS * 24 * 3600 * 1000;
}

/** Where the winner writes to claim the prize (same address as the legal pages). */
export const CONTEST_CONTACT_EMAIL = "contact.istanbulrunner@proton.me";

/** The e-mail the winner's "Write to us" button opens: subject and body carry the claim
 *  code and nickname so the owner can match the message to the decided winner. The
 *  player adds name and address themselves; the game never stores them. */
export function claimMailto(winner: Pick<ContestWinner, "nickname" | "claim_code">, lang: "tr" | "en"): string {
  const code = winner.claim_code ?? "";
  const subject = lang === "tr" ? `iPhone 17 Pro Max yarışması – talep kodu ${code}` : `iPhone 17 Pro Max contest – claim code ${code}`;
  const body =
    lang === "tr"
      ? `Merhaba,\n\nYarışmayı kazandım.\nTakma adım: ${winner.nickname}\nTalep kodum: ${code}\n\nAd Soyad:\nTeslimat adresi:\nTelefon:\n`
      : `Hello,\n\nI won the contest.\nNickname: ${winner.nickname}\nClaim code: ${code}\n\nFull name:\nDelivery address:\nPhone:\n`;
  return `mailto:${CONTEST_CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
