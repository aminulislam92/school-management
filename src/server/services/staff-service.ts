// Business rules: a staff member's service and retirement (T11.1). Pure functions on "YYYY-MM-DD"
// dates, no database, so each rule has a unit test.
//   retirement   the day they turn RETIREMENT_AGE (60, the non-government teachers' rule), unless the
//                school set a date by hand; 29 February birthdays retire on 28 February
//   service      whole years, months and days from the first day of work (first job, or this school)
//                to a day (today, or retirement when that has passed)

export const RETIREMENT_AGE = 60;

const parts = (ymd: string) => ymd.split("-").map(Number) as [number, number, number];
const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The same day `years` later; a 29 February that doesn't exist that year becomes the 28th. */
export function addYears(ymd: string, years: number): string {
  const [y, m, d] = parts(ymd);
  const year = y + years;
  return `${year}-${pad(m)}-${pad(Math.min(d, daysIn(year, m)))}`;
}

/** When they retire: the date set by hand, else the day they turn 60; null without a birth date. */
export function retirementOn(dateOfBirth: string | null, setByHand: string | null = null, age = RETIREMENT_AGE): string | null {
  if (setByHand) return setByHand;
  return dateOfBirth ? addYears(dateOfBirth, age) : null;
}

export type Span = { years: number; months: number; days: number };

/** Whole years, months and days from `from` to `to` (both "YYYY-MM-DD"); null when `to` is before `from`. */
export function span(from: string, to: string): Span | null {
  if (to < from) return null;
  const [y1, m1, d1] = parts(from);
  const [y2, m2, d2] = parts(to);
  let months = (y2 - y1) * 12 + (m2 - m1);
  if (d2 < d1) months--;
  // the day `months` after `from` (the 31st becomes the month's last day), then the days left
  const ay = y1 + Math.floor((m1 - 1 + months) / 12);
  const am = ((m1 - 1 + months) % 12) + 1;
  const anchor = Date.UTC(ay, am - 1, Math.min(d1, daysIn(ay, am)));
  const days = Math.round((Date.UTC(y2, m2 - 1, d2) - anchor) / 86_400_000);
  return { years: Math.floor(months / 12), months: months % 12, days };
}

/**
 * Their service so far: from the first day in any job (else the day they joined this school) to
 * today, or to retirement when that has passed. null without a starting day.
 */
export function serviceLength(p: { firstJoiningDate: string | null; joiningDate: string | null; retirement: string | null }, today: string): Span | null {
  const from = p.firstJoiningDate ?? p.joiningDate;
  if (!from) return null;
  const to = p.retirement && p.retirement < today ? p.retirement : today;
  return span(from, to);
}

/** How long until they retire (null when it has passed or isn't known). */
export function untilRetirement(retirement: string | null, today: string): Span | null {
  if (!retirement || retirement <= today) return null;
  return span(today, retirement);
}

/** Their age on a day (whole years); null without a birth date. */
export function ageOn(dateOfBirth: string | null, day: string): number | null {
  return dateOfBirth ? (span(dateOfBirth, day)?.years ?? null) : null;
}
