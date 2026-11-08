/** Play Families policy, mixed audience: a neutral age screen asks the birth year once.
 *  Only the resulting group is stored on the phone; the year itself is never kept or sent. */
export type Audience = "child" | "teen" | "adult";

/** Under this age a player is a child (COPPA, Play Families policy). */
export const CHILD_UNDER = 13;
/** From this age a player is an adult (Turkish law, prize contests). */
export const ADULT_FROM = 18;
/** The birth-year list goes this many years back. */
export const OLDEST_AGE = 100;

/** The age the player has certainly reached: only the year is asked, so someone born in 2013
 *  counts as 12 throughout 2026. Erring young is the protective side for every threshold. */
export function ageFromBirthYear(birthYear: number, now: Date = new Date()): number {
  return now.getFullYear() - birthYear - 1;
}

export function audienceFromBirthYear(birthYear: number, now: Date = new Date()): Audience {
  const age = ageFromBirthYear(birthYear, now);
  if (age < CHILD_UNDER) return "child";
  if (age < ADULT_FROM) return "teen";
  return "adult";
}

/** Newest first, from this year back OLDEST_AGE years. No year is preselected. */
export function birthYears(now: Date = new Date()): number[] {
  const top = now.getFullYear();
  return Array.from({ length: OLDEST_AGE + 1 }, (_, i) => top - i);
}

export function parseAudience(raw: unknown): Audience | null {
  return raw === "child" || raw === "teen" || raw === "adult" ? raw : null;
}

/** The prize contest is for players aged 13 and over. Children never see it. */
export const contestAllowed = (audience: Audience | null): boolean => audience === "teen" || audience === "adult";

/** Children keep the random nickname the game gives them (nothing typed by a child is shown to others). */
export const nicknameEditable = (audience: Audience | null): boolean => audience === "teen" || audience === "adult";
