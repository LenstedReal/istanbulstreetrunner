// 3.0.1: the terms of use are accepted once, before the first run. The choice is kept on the phone
// and, with an online account, on the server with its date (the same notice call the contest
// notice uses). Without a connection the game goes on and the server is told at the next chance.
import { useCallback, useEffect, useState } from "react";

import { api } from "@/src/api";
import { storage } from "@/src/utils/storage";

/** Change this id (and the server's list) only when the terms change so much that players must accept again. */
export const TERMS_NOTICE_ID = "terms_2026_12";
const ACCEPTED_KEY = "terms_accepted";
const SYNC_KEY = "terms_accepted_sync";

async function sync(): Promise<void> {
  try {
    await api.ackNotice(TERMS_NOTICE_ID);
    await storage.setItem(SYNC_KEY, "");
  } catch {
    // Still marked as waiting: the next launch tries again.
  }
}

/** @param online the player's account is connected */
export function useTermsConsent(online: boolean) {
  const [state, setState] = useState<"checking" | "due" | "done">("checking");

  useEffect(() => {
    let alive = true;
    void (async () => {
      let accepted = "";
      try {
        accepted = (await storage.getItem<string>(ACCEPTED_KEY, "")) ?? "";
      } catch {
        // Unreadable storage: ask again.
      }
      if (alive) setState((s) => (s === "checking" ? (accepted === TERMS_NOTICE_ID ? "done" : "due") : s));
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!online || state !== "done") return;
    void (async () => {
      if ((await storage.getItem<string>(SYNC_KEY, "")) === TERMS_NOTICE_ID) await sync();
    })().catch(() => undefined);
  }, [online, state]);

  const accept = useCallback(() => {
    void (async () => {
      try {
        // Waiting mark first: closing the game right here must not lose the server copy.
        await storage.setItem(SYNC_KEY, TERMS_NOTICE_ID);
        await storage.setItem(ACCEPTED_KEY, TERMS_NOTICE_ID);
      } catch {
        // Not stored: the question comes back at the next launch, the game still opens.
      }
      setState("done"); // the effect above tells the server when the account is online
    })();
  }, []);

  return { due: state === "due", pending: state !== "done", accept };
}
