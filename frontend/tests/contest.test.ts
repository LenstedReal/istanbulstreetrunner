import assert from "node:assert/strict";
import { test } from "node:test";

import { claimMailto, CONTEST_RULES_URL, contestProgress, contestState, contestVisible } from "@/src/contest";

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

test("the claim e-mail carries the code and nickname and goes to the contact address", () => {
  const url = claimMailto({ nickname: "Boğaz Kaplanı", claim_code: "TS65T2S8" }, "tr");
  assert.ok(url.startsWith("mailto:contact.istanbulrunner@proton.me?subject="));
  const subject = decodeURIComponent(url.split("subject=")[1].split("&body=")[0]);
  const body = decodeURIComponent(url.split("&body=")[1]);
  assert.equal(subject, "iPhone 17 Pro Max yarışması – talep kodu TS65T2S8");
  assert.ok(body.includes("Takma adım: Boğaz Kaplanı") && body.includes("Talep kodum: TS65T2S8") && body.includes("Teslimat adresi:"));
  assert.ok(decodeURIComponent(claimMailto({ nickname: "Kaplan", claim_code: null }, "en")).includes("Claim code: \n"));
});

test("after the end the contest disappears for everyone except the winner, who keeps the panel for 30 days", () => {
  const end = "2027-01-07T18:00:00+03:00";
  const endMs = Date.parse(end);
  const base = { enabled: true, phase: "ended" as const, ends_at: end };
  assert.equal(contestVisible(undefined), true); // still loading: no flicker
  assert.equal(contestVisible({ ...base, phase: "before" }), true);
  assert.equal(contestVisible({ ...base, phase: "live" }), true);
  assert.equal(contestVisible({ ...base, enabled: false, phase: "live" }), false);
  assert.equal(contestVisible({ ...base, winner: null }), false);
  const other = { public_id: "x", nickname: "Boğaz Kaplanı", score: 1, is_me: false, claim_code: null };
  assert.equal(contestVisible({ ...base, winner: other }), false);
  const me = { ...other, is_me: true, claim_code: "TS65T2S8" };
  assert.equal(contestVisible({ ...base, winner: me }, endMs + 24 * 3600 * 1000), true);
  assert.equal(contestVisible({ ...base, winner: me }, endMs + 31 * 24 * 3600 * 1000), false);
});
