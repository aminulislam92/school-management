// The weekly class routine (US-9.2, T5.17). Pure: no database, so it has tests.
//   periods  numbered 1..MAX_PERIODS, each with a start and end time ("08:00", 24-hour),
//            the same on every day of the week for one section
//   cells    one per school day × period: a subject, a teacher, a room — or empty
//   clash    a teacher in two places at once: the same day and times that overlap, in another
//            section of the same session (sections may ring their bells at different times,
//            so times are compared, not period numbers)
export const MAX_PERIODS = 10;
export const DAYS = ["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"] as const;
export type Day = (typeof DAYS)[number];

export type PeriodTime = { periodNo: number; start: string; end: string };
export type Cell = { day: Day; periodNo: number; subjectId: number | null; staffId: number | null; room: string | null };
/** `where`: the other section's name in both languages ("Class Six A"). */
export type Where = { bn: string; en: string };
export type Booked = { day: Day; start: string; end: string; staffId: number; where: Where };
export type Clash = { day: Day; periodNo: number; staffId: number; where: Where };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isTime = (s: string) => TIME.test(s);
const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
export const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) => minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end);

/** Times in order, each ending after it starts, none overlapping the next. Errors by period number. */
export function timeErrors(times: readonly PeriodTime[]): Record<number, string> {
  const e: Record<number, string> = {};
  const sorted = [...times].sort((a, b) => a.periodNo - b.periodNo);
  sorted.forEach((t, i) => {
    if (!isTime(t.start) || !isTime(t.end)) e[t.periodNo] = "time";
    else if (minutes(t.end) <= minutes(t.start)) e[t.periodNo] = "order";
    else if (i > 0 && isTime(sorted[i - 1].end) && minutes(t.start) < minutes(sorted[i - 1].end)) e[t.periodNo] = "overlap";
  });
  return e;
}

/** Each teacher this routine puts somewhere they are already booked (`booked`: the other sections). */
export function findClashes(cells: readonly Cell[], times: readonly PeriodTime[], booked: readonly Booked[]): Clash[] {
  const at = new Map(times.map((t) => [t.periodNo, t]));
  const out: Clash[] = [];
  for (const c of cells) {
    const t = at.get(c.periodNo);
    if (!c.staffId || !t) continue;
    const hit = booked.find((b) => b.staffId === c.staffId && b.day === c.day && overlaps(t, b));
    if (hit) out.push({ day: c.day, periodNo: c.periodNo, staffId: c.staffId, where: hit.where });
  }
  // the same teacher twice in this section at the same time can't happen (one cell per day × period)
  return out;
}

/** The routine form: `t:<n>:start`, `t:<n>:end`, `c:<DAY>:<n>:subject|staff|room`. */
export function readRoutineForm(f: FormData, days: readonly Day[], periods: number) {
  const id = (v: FormDataEntryValue | null) => (/^\d{1,9}$/.test(String(v ?? "")) && Number(v) > 0 ? Number(v) : null);
  const n = Math.min(Math.max(1, periods), MAX_PERIODS);
  const times: PeriodTime[] = [];
  for (let p = 1; p <= n; p++) times.push({ periodNo: p, start: String(f.get(`t:${p}:start`) ?? "").trim(), end: String(f.get(`t:${p}:end`) ?? "").trim() });
  const cells: Cell[] = [];
  for (const day of days)
    for (let p = 1; p <= n; p++) {
      const subjectId = id(f.get(`c:${day}:${p}:subject`));
      const staffId = id(f.get(`c:${day}:${p}:staff`));
      const room = String(f.get(`c:${day}:${p}:room`) ?? "").trim().slice(0, 20) || null;
      if (subjectId || staffId || room) cells.push({ day, periodNo: p, subjectId, staffId, room });
    }
  return { times, cells };
}

/** Today's periods first in the week, starting from `today`'s day (for the portal). */
export function weekFrom(days: readonly Day[], today: Day): Day[] {
  const i = days.indexOf(today);
  return i < 0 ? [...days] : [...days.slice(i), ...days.slice(0, i)];
}
