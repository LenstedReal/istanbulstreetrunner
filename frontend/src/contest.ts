// iPhone 17 Pro Max contest: cancelled permanently in 3.0.0. What is left here is pure (the
// unit tests run it): whether the short cancellation card shows, and whether the one-time
// "Okudum, anladım" notice is still due. The server decides; the phone's clock never does.
import type { ContestOut } from "@/src/api";
import { LEGAL_BASE_URL } from "@/src/legal/base";

/** The rules page on the game site; it now opens with the cancellation notice. */
export const CONTEST_RULES_URL = `${LEGAL_BASE_URL}/yarisma.html`;

export const CONTEST_CANCELLED = "cancelled_permanently";

/** The id the account stores on the server when the player taps "Okudum, anladım". */
export const CONTEST_NOTICE_ID = "contest_cancel_3.0.0";

/** The cancellation card above the world list: only while the server reports the contest as
 *  cancelled AND still wants the card shown. Loading, offline or anything else: no card, and
 *  never an active contest card (3.0.0 has none). */
export function contestCancelCardVisible(info: Pick<ContestOut, "status" | "tab_visible"> | undefined): boolean {
  return !!info && info.status === CONTEST_CANCELLED && info.tab_visible === true;
}

export interface NoticeInput {
  /** The player may see contest content at all (13+, age known). */
  allowed: boolean;
  /** "Okudum, anladım" was tapped on this phone. */
  localAck: boolean;
  /** Notices the account acknowledged on any device (null: no online account / not loaded). */
  serverAcks: readonly string[] | null;
}

/** Whether the one-time cancellation notice is still due. The text ships inside the app, so it
 *  shows offline as well; an acknowledgement on this phone or on the account ends it. */
export function contestNoticeDue({ allowed, localAck, serverAcks }: NoticeInput): boolean {
  if (!allowed || localAck) return false;
  return !(serverAcks ?? []).includes(CONTEST_NOTICE_ID);
}
