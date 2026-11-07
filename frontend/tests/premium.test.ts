import assert from "node:assert/strict";
import { test } from "node:test";

import { dateTime, setLang } from "@/src/i18n";
import { premiumStatus } from "@/src/premium";

const info = (ent: { willRenew: boolean; expirationDate: string | null } | undefined) => ({ entitlements: { active: ent ? { premium: ent } : {} } });

test("an active subscription reports its next renewal", () => {
  const s = premiumStatus(info({ willRenew: true, expirationDate: "2026-12-07T18:29:00Z" }));
  assert.equal(s.active, true);
  assert.equal(s.willRenew, true);
  assert.equal(s.until, Date.parse("2026-12-07T18:29:00Z"));
});

test("a subscription cancelled in Google Play stays active until its end and then stops", () => {
  const s = premiumStatus(info({ willRenew: false, expirationDate: "2026-11-07T18:34:00Z" }));
  assert.equal(s.active, true);
  assert.equal(s.willRenew, false);
  assert.equal(s.until, Date.parse("2026-11-07T18:34:00Z"));
});

test("no entitlement, or no date, gives nothing to show", () => {
  assert.deepEqual(premiumStatus(info(undefined)), { active: false, willRenew: false, until: null });
  assert.deepEqual(premiumStatus(info({ willRenew: true, expirationDate: null })), { active: true, willRenew: true, until: null });
  assert.equal(premiumStatus(info({ willRenew: true, expirationDate: "not a date" })).until, null);
});

test("the renewal moment is shown in the current language, local time, zero-padded", () => {
  const ms = new Date(2026, 10, 7, 9, 5).getTime(); // 7 November 2026, 09:05 local
  setLang("tr");
  assert.equal(dateTime(ms), "7 Kasım 09:05");
  setLang("en");
  assert.equal(dateTime(ms), "7 November 09:05");
  assert.equal(dateTime(Number.NaN), "");
});
