import assert from "node:assert/strict";
import { test } from "node:test";

import {
  duePending,
  earliestSubmit,
  enqueue,
  LOCAL_RUN_MAX_AGE_MS,
  nextDueIn,
  parsePending,
  PENDING_MAX_AGE_MS,
  SUBMIT_MARGIN_MS,
  withSession,
  type PendingRun,
} from "@/src/cloudsave";

const body = (durationMs: number) => ({ score: 100, coins: 3, distance: 50, duration_ms: durationMs, revives: 0 });

test("a run is never sent before its session covers the run's duration", () => {
  const sessAt = 1_000_000;
  // Session from before the run: due at once.
  assert.ok(earliestSubmit(sessAt, 60_000) <= sessAt + 60_000);
  assert.equal(earliestSubmit(sessAt, 60_000), sessAt + 60_000 - SUBMIT_MARGIN_MS);
  // The server allows duration <= elapsed + 5 s; sending at the earliest time leaves 2 s in hand.
  const elapsedAtSend = (earliestSubmit(sessAt, 90_000) - sessAt) / 1000;
  assert.ok(90 <= elapsedAtSend + 5 - 2);
  assert.equal(earliestSubmit(sessAt, 1000), sessAt);
  assert.equal(earliestSubmit(sessAt, Number.NaN), sessAt);
});

test("sessionless runs wait for a session, then become due", () => {
  const now = 50_000_000;
  let list: PendingRun[] = [];
  list = enqueue(list, { runId: null, at: now, body: body(40_000) });
  list = enqueue(list, { runId: "r1", at: now - 100_000, body: body(30_000) });
  assert.equal(list.length, 2);
  assert.deepEqual(duePending(list, now).map((p) => p.runId), ["r1"]);
  assert.equal(nextDueIn(list, now), 0);
  // The sessionless run gets a session now: it waits 37 s.
  const late = withSession(list[0], "r2", now);
  assert.equal(late.key, `local-${now}`);
  assert.equal(late.notBefore, now + 40_000 - SUBMIT_MARGIN_MS);
  list = enqueue(list, late);
  assert.equal(list.length, 2, "same key replaces the entry");
  assert.deepEqual(duePending(list, now).map((p) => p.runId), ["r1"]);
  assert.equal(nextDueIn([late], now), 37_000);
  assert.deepEqual(duePending([late], now + 37_000).map((p) => p.runId), ["r2"]);
});

test("queue survives a reload and drops what the server would no longer take", () => {
  const now = 90_000_000;
  const list = [
    { runId: "fresh", at: now - 1000, body: body(1000) },
    { runId: "expired", at: now - PENDING_MAX_AGE_MS - 1, body: body(1000) },
    { runId: null, at: now - PENDING_MAX_AGE_MS - 1, body: body(1000) },
    { runId: null, at: now - LOCAL_RUN_MAX_AGE_MS - 1, body: body(1000) },
    { runId: 5, at: now, body: body(1000) },
  ];
  const parsed = parsePending(JSON.stringify(list), now);
  assert.deepEqual(parsed.map((p) => p.runId), ["fresh", null]);
  assert.equal(parsed[0].key, "fresh");
  assert.equal(nextDueIn([], now), null);
});
