import assert from "node:assert/strict";
import { test } from "node:test";

import { CONTEST_NOTICE_ID, CONTEST_RULES_URL, contestCancelCardVisible, contestNoticeDue } from "@/src/contest";

test("the rules page (now opening with the cancellation) lives on the game site", () => {
  assert.equal(CONTEST_RULES_URL, "https://lenstedreal.github.io/istanbulstreetrunner/yarisma.html");
});

test("the cancellation card shows only while the server reports a cancelled contest it still shows", () => {
  assert.equal(contestCancelCardVisible(undefined), false); // loading or offline: nothing, never an active card
  assert.equal(contestCancelCardVisible({ status: "cancelled_permanently", tab_visible: true }), true);
  assert.equal(contestCancelCardVisible({ status: "cancelled_permanently", tab_visible: false }), false);
  assert.equal(contestCancelCardVisible({ status: "active", tab_visible: true }), false); // 3.0.0 has no active contest
  assert.equal(contestCancelCardVisible({}), false); // a server before 3.0.0 sends neither field
});

test("the one-time notice: 13+ only, ends with an acknowledgement on this phone or on the account", () => {
  assert.equal(contestNoticeDue({ allowed: true, localAck: false, serverAcks: null }), true); // offline: the text ships with the app
  assert.equal(contestNoticeDue({ allowed: true, localAck: false, serverAcks: [] }), true);
  assert.equal(contestNoticeDue({ allowed: true, localAck: true, serverAcks: [] }), false);
  assert.equal(contestNoticeDue({ allowed: true, localAck: false, serverAcks: [CONTEST_NOTICE_ID] }), false); // read on another phone
  assert.equal(contestNoticeDue({ allowed: false, localAck: false, serverAcks: null }), false); // children never saw the contest
  assert.equal(CONTEST_NOTICE_ID, "contest_cancel_3.0.0"); // must match backend services.NOTICE_IDS
});
