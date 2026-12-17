// 3.0.0: the one-time "contest cancelled" notice on the main menu. Shown once per player:
// the acknowledgement is kept on the phone and, with an online account, on the server, so the
// same account does not see it again after a reinstall or on a new phone.
import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/src/api";
import { CONTEST_NOTICE_ID, contestNoticeDue } from "@/src/contest";
import { storage } from "@/src/utils/storage";

const ACK_KEY = "notice_contest_cancel_ack";
/** Tapped while offline (or the call failed): sent to the server at the next chance. */
const SYNC_KEY = "notice_contest_cancel_sync";
/** How long the menu waits for the account's acknowledgements before showing the notice anyway. */
const SERVER_WAIT_MS = 6000;

type NoticeState = "checking" | "due" | "done";

async function serverAcks(online: boolean): Promise<string[] | null> {
  if (!online) return null;
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), SERVER_WAIT_MS));
  try {
    const me = await Promise.race([api.me(), timeout]);
    return me ? (me.notice_acks ?? []) : null;
  } catch {
    return null; // offline or asleep: the notice still shows (its text ships with the app)
  }
}

async function syncAck(): Promise<void> {
  try {
    await api.ackNotice(CONTEST_NOTICE_ID);
    await storage.setItem(SYNC_KEY, false);
  } catch {
    await storage.setItem(SYNC_KEY, true); // next launch tries again
  }
}

/** Longest wait for the account to connect (a sleeping server) before deciding without it. */
const ACCOUNT_WAIT_MS = 8000;

/**
 * @param allowed   the player may see contest content (13+, age known)
 * @param menuReady the main menu is on screen (intro done, age known, profile loaded)
 * @param account   the profile's account state ("loading" while it connects)
 */
export function useContestNotice(allowed: boolean, menuReady: boolean, account: string) {
  const [state, setState] = useState<NoticeState>("checking");
  const [waitedLong, setWaitedLong] = useState(false);
  const decided = useRef(false);
  const online = account === "online";
  const ready = menuReady && (account !== "loading" || waitedLong);

  useEffect(() => {
    if (!menuReady || account !== "loading" || waitedLong) return;
    const timer = setTimeout(() => setWaitedLong(true), ACCOUNT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [menuReady, account, waitedLong]);

  useEffect(() => {
    // Under 13 (or age unknown) the notice never shows; `due` below is false whatever the state.
    if (!ready || decided.current || !allowed) return;
    let cancelled = false;
    void (async () => {
      const localAck = (await storage.getItem<boolean>(ACK_KEY, false)) === true;
      const acks = localAck ? null : await serverAcks(online);
      if (cancelled) return;
      decided.current = true;
      if (contestNoticeDue({ allowed, localAck, serverAcks: acks })) {
        setState("due");
        return;
      }
      setState("done");
      // Read on another phone: remember it here too, so this phone never asks the server again.
      if (!localAck) await storage.setItem(ACK_KEY, true);
    })();
    return () => {
      cancelled = true;
    };
  }, [allowed, ready, online]);

  // An acknowledgement made offline reaches the account once it is online.
  useEffect(() => {
    if (!online) return;
    void (async () => {
      if ((await storage.getItem<boolean>(SYNC_KEY, false)) === true) await syncAck();
    })();
  }, [online]);

  const acknowledge = useCallback(() => {
    setState("done");
    void (async () => {
      await storage.setItem(ACK_KEY, true);
      if (online) await syncAck();
      else await storage.setItem(SYNC_KEY, true);
    })();
  }, [online]);

  return { due: allowed && state === "due", acknowledge };
}
