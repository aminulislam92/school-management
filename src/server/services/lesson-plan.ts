// Class plans (T15.1): the rules, no database — the forms and the tests import them.
//   The week starts on Saturday (the school week in Bangladesh); a WEEKLY plan is dated by it.
//   DRAFT → hand in → SUBMITTED (approval on) or PUBLISHED (approval off); SUBMITTED → approve →
//   PUBLISHED, or return (with a note) → RETURNED; RETURNED/DRAFT can be edited and handed in again.
//   A PUBLISHED plan is fixed (parents have seen it); a SUBMITTED one waits for the reviewer.
export const LESSON_PLAN_KINDS = ["DAILY", "WEEKLY"] as const;
export type LessonPlanKind = (typeof LESSON_PLAN_KINDS)[number];
export const LESSON_PLAN_STATUSES = ["DRAFT", "SUBMITTED", "RETURNED", "PUBLISHED"] as const;
export type LessonPlanStatus = (typeof LESSON_PLAN_STATUSES)[number];
export const TAUGHT = ["DONE", "PARTIAL", "NOT_DONE"] as const;
export type Taught = (typeof TAUGHT)[number];

export const TOPIC_MAX = 300;
export const FIELD_MAX = 4000;
export const NOTE_MAX = 500;

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const toDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const ymdOf = (d: Date) => d.toISOString().slice(0, 10);

/** The Saturday a day's week starts on ("2026-11-27", a Friday → "2026-11-21"). */
export function weekStartOf(ymd: string): string {
  const d = toDate(ymd);
  const back = (d.getUTCDay() + 1) % 7; // Sat → 0, Sun → 1, …, Fri → 6
  d.setUTCDate(d.getUTCDate() - back);
  return ymdOf(d);
}

/** The seven days of the week that starts on `saturday`. */
export function weekDays(saturday: string): string[] {
  const d = toDate(saturday);
  return Array.from({ length: 7 }, (_, i) => ymdOf(new Date(d.getTime() + i * 86_400_000)));
}

/**
 * The week families are told about (T15.4) by the evening job: from Friday evening the coming
 * week; on any other day the week already running (a plan published late is still announced).
 */
export const weekToTell = (today: string) => weekStartOf(ymdOf(new Date(toDate(today).getTime() + 86_400_000)));

/** The date a plan is kept under: the day itself (DAILY), or its week's Saturday (WEEKLY). */
export const planDate = (kind: LessonPlanKind, ymd: string) => (kind === "WEEKLY" ? weekStartOf(ymd) : ymd);

/** May the writer still change it? */
export const canEdit = (status: LessonPlanStatus) => status === "DRAFT" || status === "RETURNED";

/** What handing in makes it: waits for the reviewer, or goes straight to parents. */
export const statusOnSubmit = (approval: boolean): LessonPlanStatus => (approval ? "SUBMITTED" : "PUBLISHED");

/** The reviewer's answer: only a handed-in plan; returning needs a reason. */
export function review(status: LessonPlanStatus, decision: "approve" | "return", note: string): { ok: true; status: LessonPlanStatus } | { ok: false; error: "notWaiting" | "note" } {
  if (status !== "SUBMITTED") return { ok: false, error: "notWaiting" };
  if (decision === "return" && !note.trim()) return { ok: false, error: "note" };
  return { ok: true, status: decision === "approve" ? "PUBLISHED" : "RETURNED" };
}

/** What parents and students see of a published plan: the topic and outcomes, or everything. */
export function forFamilies<T extends { topic: string; outcomes: string | null; method: string | null; materials: string | null; assessment: string | null }>(plan: T, showFull: boolean) {
  return showFull ? { topic: plan.topic, outcomes: plan.outcomes, method: plan.method, materials: plan.materials, assessment: plan.assessment } : { topic: plan.topic, outcomes: plan.outcomes, method: null, materials: null, assessment: null };
}

export type LessonPlanInput = { kind: LessonPlanKind; date: string; sectionId: number; subjectId: number; topic: string; outcomes: string | null; method: string | null; materials: string | null; assessment: string | null };
export type LessonPlanField = "kind" | "date" | "sectionId" | "subjectId" | "topic" | "outcomes" | "method" | "materials" | "assessment";

const text = (raw: string | null, max: number) => {
  const v = (raw ?? "").replace(/\r\n/g, "\n").trim();
  return v.length > max ? undefined : v || null;
};

/** The plan form; the date is kept as its plan date (a weekly plan → its Saturday). */
export function parseLessonPlanForm(get: (k: LessonPlanField) => string | null): { ok: true; value: LessonPlanInput } | { ok: false; error: LessonPlanField } {
  const kind = get("kind") as LessonPlanKind;
  if (!LESSON_PLAN_KINDS.includes(kind)) return { ok: false, error: "kind" };
  const date = (get("date") ?? "").trim();
  if (!YMD.test(date) || Number.isNaN(toDate(date).getTime()) || ymdOf(toDate(date)) !== date) return { ok: false, error: "date" }; // 2026-02-30 too
  const sectionId = Number(get("sectionId"));
  if (!Number.isInteger(sectionId) || sectionId < 1) return { ok: false, error: "sectionId" };
  const subjectId = Number(get("subjectId"));
  if (!Number.isInteger(subjectId) || subjectId < 1) return { ok: false, error: "subjectId" };
  const topic = text(get("topic"), TOPIC_MAX);
  if (!topic) return { ok: false, error: "topic" };
  const out: Partial<Record<LessonPlanField, string | null>> = {};
  for (const k of ["outcomes", "method", "materials", "assessment"] as const) {
    const v = text(get(k), FIELD_MAX);
    if (v === undefined) return { ok: false, error: k };
    out[k] = v;
  }
  return { ok: true, value: { kind, date: planDate(kind, date), sectionId, subjectId, topic, outcomes: out.outcomes ?? null, method: out.method ?? null, materials: out.materials ?? null, assessment: out.assessment ?? null } };
}

// ── T15.5 after the class ───────────────────────────────────────────────

export const TAUGHT_NOTE_MAX = 300;

/** Can the teacher say how the class went? A handed-in plan whose day (or week) has begun. */
export const canMarkTaught = (status: LessonPlanStatus, planYmd: string, today: string) => (status === "SUBMITTED" || status === "PUBLISHED") && planYmd <= today;

export type TaughtInput = { taught: Taught; note: string | null; carry: boolean };

/** The after-class form: done needs nothing; partly / not done needs what is left or why. Carrying over only then. */
export function parseTaught(get: (k: "taught" | "note" | "carry") => string | null): { ok: true; value: TaughtInput } | { ok: false; error: "taught" | "note" } {
  const taught = get("taught") as Taught;
  if (!TAUGHT.includes(taught)) return { ok: false, error: "taught" };
  const note = text(get("note"), TAUGHT_NOTE_MAX);
  if (note === undefined) return { ok: false, error: "note" };
  if (taught === "DONE") return { ok: true, value: { taught, note, carry: false } };
  if (!note) return { ok: false, error: "note" };
  return { ok: true, value: { taught, note, carry: get("carry") === "on" } };
}

const DAY_CODES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
/** "2026-12-01" → "TUE". */
export const dayCodeOf = (ymd: string) => DAY_CODES[toDate(ymd).getUTCDay()];

/**
 * Where the rest goes: a weekly plan → the next week; a daily one → the next school day that has
 * this subject in the routine (`classDays`; null = the section has no routine: any school day).
 * Within two weeks, else null.
 */
export function nextClassDate(kind: LessonPlanKind, ymd: string, off: ReadonlySet<string>, classDays: ReadonlySet<string> | null): string | null {
  const day = (i: number) => ymdOf(new Date(toDate(ymd).getTime() + i * 86_400_000));
  if (kind === "WEEKLY") return day(7);
  for (let i = 1; i <= 14; i++) {
    const code = dayCodeOf(day(i));
    if (off.has(code) || (classDays && !classDays.has(code))) continue;
    return day(i);
  }
  return null;
}

/** The rest of a class, written into the next plan's method once (it may already be there). */
export function withCarried(method: string | null, carried: string): string {
  const now = method ?? "";
  if (now.includes(carried)) return now;
  return (carried + (now ? `\n\n${now}` : "")).slice(0, FIELD_MAX);
}

// ── T15.6 the head teacher's report ─────────────────────────────────────

export type ReportSlot = { staffId: number; due: number; plans: readonly { status: string; taught: string | null }[] };
export type TeacherTally = { due: number; written: number; handedIn: number; published: number; done: number; partial: number; notDone: number; unmarked: number };

/**
 * Per teacher, one week: plans due (weekly: one per section-subject; daily: one per class day),
 * written (any state), handed in (waiting or published), published, and of the handed-in ones how
 * the class went (not yet said = unmarked).
 */
export function teacherReport(slots: readonly ReportSlot[]): Map<number, TeacherTally> {
  const out = new Map<number, TeacherTally>();
  for (const s of slots) {
    const t = out.get(s.staffId) ?? { due: 0, written: 0, handedIn: 0, published: 0, done: 0, partial: 0, notDone: 0, unmarked: 0 };
    t.due += s.due;
    for (const p of s.plans) {
      t.written++;
      if (p.status !== "SUBMITTED" && p.status !== "PUBLISHED") continue;
      t.handedIn++;
      if (p.status === "PUBLISHED") t.published++;
      if (p.taught === "DONE") t.done++;
      else if (p.taught === "PARTIAL") t.partial++;
      else if (p.taught === "NOT_DONE") t.notDone++;
      else t.unmarked++;
    }
    out.set(s.staffId, t);
  }
  return out;
}

/** Handed in out of due, as a whole percent (nothing due → null). */
export const handedInRate = (t: Pick<TeacherTally, "due" | "handedIn">) => (t.due > 0 ? Math.min(100, Math.round((t.handedIn * 100) / t.due)) : null);
