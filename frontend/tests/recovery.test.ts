import assert from "node:assert/strict";
import { test } from "node:test";

import {
  codeKind,
  DEFAULT_NAG,
  formatCode,
  nagAfterRun,
  nagDue,
  nagLater,
  nagNoted,
  nagRenewed,
  normalizeCode,
  packStoredCode,
  parseNag,
  RECOVERY_AGAIN_AFTER,
  RECOVERY_FIRST_AT,
  RECOVERY_SLOW_EVERY,
  unpackStoredCode,
} from "@/src/recovery";

test("codes are read the way the server compares them", () => {
  assert.equal(normalizeCode(" abcd-efgh jklm\n"), "ABCDEFGHJKLM");
  assert.equal(codeKind("abcd-efgh-jklm"), "transfer");
  assert.equal(codeKind("ABCD EFGH JKLM NPQR"), "recovery");
  assert.equal(codeKind("ABCD-EFGH"), null);
  assert.equal(codeKind("ABCD-EFGH-JKLM-NP"), null);
  assert.equal(formatCode("abcdefghjklmnpqr"), "ABCD-EFGH-JKLM-NPQR");
  assert.equal(formatCode("ABCD-EFG"), "ABCD-EFG");
  assert.equal(formatCode("abcd"), "ABCD");
  assert.equal(formatCode("ABCDEFGHJKLMNPQRSTUV"), "ABCD-EFGH-JKLM-NPQR"); // pasted too much: cut at 16
});

test("the stored code belongs to one account", () => {
  const raw = packStoredCode("p1", "abcd efgh jklm npqr");
  assert.equal(unpackStoredCode(raw, "p1"), "ABCD-EFGH-JKLM-NPQR");
  assert.equal(unpackStoredCode(raw, "p2"), null);
  assert.equal(unpackStoredCode(raw, null), null);
  assert.equal(unpackStoredCode(null, "p1"), null);
  assert.equal(unpackStoredCode("p1|ABCD", "p1"), null);
});

test("reminder: after the 2nd run, later = 5 runs, then every 20, never after 'written down'", () => {
  let s = { ...DEFAULT_NAG };
  for (let i = 0; i < RECOVERY_FIRST_AT - 1; i++) s = nagAfterRun(s);
  assert.equal(nagDue(s, "p1"), false);
  s = nagAfterRun(s);
  assert.equal(nagDue(s, "p1"), true);
  assert.equal(nagDue(s, null), false, "no account, nothing to remind");
  s = nagLater(s);
  assert.equal(s.next, s.runs + RECOVERY_AGAIN_AFTER);
  s = nagLater(nagLater(s));
  assert.equal(s.next, s.runs + RECOVERY_SLOW_EVERY);
  s = nagNoted({ ...s, runs: 999 }, "p1");
  assert.equal(nagDue(s, "p1"), false);
  assert.equal(nagDue(s, "p2"), true, "another account on this phone is asked again");
  const renewed = nagRenewed(s);
  assert.equal(nagDue(renewed, "p1"), false);
  assert.equal(nagDue(nagAfterRun(renewed), "p1"), true, "a new code is asked after the next run");
});

test("reminder state survives bad storage", () => {
  assert.deepEqual(parseNag(null), DEFAULT_NAG);
  assert.deepEqual(parseNag("{bad json"), DEFAULT_NAG);
  assert.deepEqual(parseNag(JSON.stringify({ runs: 3.7, next: -1, asks: "x", noted: "" })), { runs: 3, next: RECOVERY_FIRST_AT, asks: 0, noted: null });
  const s = { runs: 7, next: 12, asks: 1, noted: "abc" };
  assert.deepEqual(parseNag(JSON.stringify(s)), s);
});
