// Homework (T15.7): the rules, no database — the forms and the tests import them.
//   Given for one section and subject (a teacher: their own), from a class plan or on its own;
//   a title, details, a due date (today up to DUE_MAX_DAYS ahead when given) and one file.
//   Never deleted: CANCELLED takes it off the portal and the bell.
export const HOMEWORK_STATUSES = ["ACTIVE", "CANCELLED"] as const;
export type HomeworkStatus = (typeof HOMEWORK_STATUSES)[number];
export const HOMEWORK_TITLE_MAX = 200;
export const HOMEWORK_DETAILS_MAX = 4000;
export const DUE_MAX_DAYS = 120;
/** Families see homework due from this many days ago on. */
export const PORTAL_PAST_DAYS = 14;

export type HomeworkField = "sectionId" | "subjectId" | "title" | "details" | "dueDate";
export type HomeworkInput = { sectionId: number; subjectId: number; title: string; details: string | null; dueDate: string };

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const toDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const ymdOf = (d: Date) => d.toISOString().slice(0, 10);
const realYmd = (s: string) => YMD.test(s) && !Number.isNaN(toDate(s).getTime()) && ymdOf(toDate(s)) === s;
const plus = (ymd: string, days: number) => ymdOf(new Date(toDate(ymd).getTime() + days * 86_400_000));

/**
 * The homework form. `today` (Dhaka) bounds a new due date: not before today, at most
 * DUE_MAX_DAYS ahead. When changing one already given, a due date already past may stay (`keep`).
 */
export function parseHomeworkForm(get: (k: HomeworkField) => string | null, today: string, keep?: string): { ok: true; value: HomeworkInput } | { ok: false; error: HomeworkField } {
  const sectionId = Number(get("sectionId"));
  if (!Number.isInteger(sectionId) || sectionId < 1) return { ok: false, error: "sectionId" };
  const subjectId = Number(get("subjectId"));
  if (!Number.isInteger(subjectId) || subjectId < 1) return { ok: false, error: "subjectId" };
  const title = (get("title") ?? "").trim();
  if (!title || [...title].length > HOMEWORK_TITLE_MAX) return { ok: false, error: "title" };
  const details = (get("details") ?? "").replace(/\r\n/g, "\n").trim();
  if ([...details].length > HOMEWORK_DETAILS_MAX) return { ok: false, error: "details" };
  const dueDate = (get("dueDate") ?? "").trim();
  if (!realYmd(dueDate)) return { ok: false, error: "dueDate" };
  if (dueDate !== keep && (dueDate < today || dueDate > plus(today, DUE_MAX_DAYS))) return { ok: false, error: "dueDate" };
  return { ok: true, value: { sectionId, subjectId, title, details: details || null, dueDate } };
}

/** Days left until it is due (0 = today, negative = past). */
export const daysLeft = (dueDate: string, today: string) => Math.round((toDate(dueDate).getTime() - toDate(today).getTime()) / 86_400_000);

/** The first due date the portal still shows. */
export const portalFrom = (today: string) => plus(today, -PORTAL_PAST_DAYS);
