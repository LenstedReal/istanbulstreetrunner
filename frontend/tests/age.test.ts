import assert from "node:assert/strict";
import { test } from "node:test";

import { ageFromBirthYear, audienceFromBirthYear, birthYears, contestAllowed, nicknameEditable, OLDEST_AGE, parseAudience } from "@/src/age-logic";

const NOV_2026 = new Date(2026, 10, 8);

test("only the birth year is asked, so the age errs young (protective side)", () => {
  assert.equal(ageFromBirthYear(2013, NOV_2026), 12);
  assert.equal(ageFromBirthYear(2000, NOV_2026), 25);
});

test("birth year maps to child (<13), teen (13-17) and adult (18+)", () => {
  assert.equal(audienceFromBirthYear(2026, NOV_2026), "child");
  assert.equal(audienceFromBirthYear(2013, NOV_2026), "child"); // could be 12: treated as a child
  assert.equal(audienceFromBirthYear(2012, NOV_2026), "teen");
  assert.equal(audienceFromBirthYear(2008, NOV_2026), "teen"); // could be 17: treated as a teen
  assert.equal(audienceFromBirthYear(2007, NOV_2026), "adult");
  assert.equal(audienceFromBirthYear(1926, NOV_2026), "adult");
});

test("the year list is neutral: this year back 100 years, newest first, nothing missing", () => {
  const years = birthYears(NOV_2026);
  assert.equal(years.length, OLDEST_AGE + 1);
  assert.equal(years[0], 2026);
  assert.equal(years[years.length - 1], 1926);
  years.forEach((y, i) => assert.equal(y, 2026 - i));
});

test("only the three known groups are read back from storage", () => {
  assert.equal(parseAudience("child"), "child");
  assert.equal(parseAudience("teen"), "teen");
  assert.equal(parseAudience("adult"), "adult");
  assert.equal(parseAudience(null), null);
  assert.equal(parseAudience("2010"), null);
  assert.equal(parseAudience(12), null);
});

test("children never see the prize contest or edit their nickname; unknown age counts as child", () => {
  assert.equal(contestAllowed("child"), false);
  assert.equal(contestAllowed(null), false);
  assert.equal(contestAllowed("teen"), true);
  assert.equal(contestAllowed("adult"), true);
  assert.equal(nicknameEditable("child"), false);
  assert.equal(nicknameEditable(null), false);
  assert.equal(nicknameEditable("teen"), true);
  assert.equal(nicknameEditable("adult"), true);
});
