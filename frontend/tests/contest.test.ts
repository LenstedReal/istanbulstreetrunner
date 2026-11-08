import assert from "node:assert/strict";
import { test } from "node:test";

import { CONTEST_RULES_URL, contestProgress, contestState } from "@/src/contest";

test("the green line is the share of the goal, clamped to 0..1", () => {
  assert.equal(contestProgress(0, 100_000), 0);
  assert.equal(contestProgress(25_000, 100_000), 0.25);
  assert.equal(contestProgress(140_000, 100_000), 1);
  assert.equal(contestProgress(-5, 100_000), 0);
  assert.equal(contestProgress(10, 0), 0);
  assert.equal(contestProgress(Number.NaN, 100_000), 0);
});

test("before the goal the card counts down the remaining players", () => {
  assert.deepEqual(contestState({ phase: "before", count: 12_345, goal: 100_000, ends_at: null }), { kind: "before", remaining: 87_655 });
  assert.deepEqual(contestState({ phase: "before", count: 100_001, goal: 100_000, ends_at: null }), { kind: "before", remaining: 0 });
});

test("live and ended carry the announced end moment, or null while unannounced", () => {
  const iso = "2027-01-07T18:00:00+03:00";
  assert.deepEqual(contestState({ phase: "live", count: 100_000, goal: 100_000, ends_at: null }), { kind: "live", endsAt: null });
  assert.deepEqual(contestState({ phase: "live", count: 100_000, goal: 100_000, ends_at: iso }), { kind: "live", endsAt: Date.parse(iso) });
  assert.deepEqual(contestState({ phase: "ended", count: 100_000, goal: 100_000, ends_at: iso }), { kind: "ended", endsAt: Date.parse(iso) });
  assert.deepEqual(contestState({ phase: "ended", count: 100_000, goal: 100_000, ends_at: "garbage" }), { kind: "ended", endsAt: null });
});

test("the rules live on the game site", () => {
  assert.equal(CONTEST_RULES_URL, "https://lenstedreal.github.io/istanbulstreetrunner/yarisma.html");
});
