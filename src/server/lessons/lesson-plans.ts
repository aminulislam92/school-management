// Class plans (T15.1), always through `sdb`. Who writes what: a teacher only their own subjects in
// their sections this year (TeacherSubjectAssignment, current session); an admin any subject that
// has a teacher this year. A plan is kept per section, subject, kind and date (a week's Saturday);
// saving again changes the same one while the writer may still edit it (services/lesson-plan.ts).
import "server-only";
import type { Role } from "@prisma/client";
import { dateOnly } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { canEdit, type LessonPlanInput, type LessonPlanKind, type LessonPlanStatus, review, statusOnSubmit } from "@/server/services/lesson-plan";

type Writer = { id: number; roles: readonly Role[] };
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });
const isAdmin = (u: Writer) => u.roles.includes("ADMIN");

/** The school's choices for class plans. */
export async function lessonPlanSettings(sdb: SchoolDb) {
  const s = await sdb.schoolSetting.findFirst({ select: { lessonPlanMode: true, lessonPlanApproval: true, lessonPlanShowFull: true } });
  return { mode: (s?.lessonPlanMode === "DAILY" ? "DAILY" : "WEEKLY") as LessonPlanKind, approval: s?.lessonPlanApproval ?? true, showFull: s?.lessonPlanShowFull ?? false };
}

/** The section-subject pairs this person may plan for this year (a teacher: their own). */
export async function writableSlots(sdb: SchoolDb, user: Writer) {
  const own = isAdmin(user) ? null : await sdb.staff.findFirst({ where: { userId: user.id, isActive: true }, select: { id: true } });
  if (!isAdmin(user) && !own) return [];
  const rows = await sdb.teacherSubjectAssignment.findMany({
    where: { session: { isCurrent: true }, ...(own ? { staffId: own.id } : {}) },
    select: {
      sessionId: true, sectionId: true, subjectId: true,
      section: { select: { name: true, class: { select: { order: true, nameBn: true, nameEn: true } } } },
      subject: { select: { code: true, nameBn: true, nameEn: true } },
      staff: { select: { nameBn: true, nameEn: true } },
    },
  });
  return rows.sort((a, b) => a.section.class.order - b.section.class.order || a.section.name.localeCompare(b.section.name) || a.subject.code.localeCompare(b.subject.code));
}

/** This year's session for the pair, if this person may plan it; null otherwise. */
async function slotFor(sdb: SchoolDb, user: Writer, sectionId: number, subjectId: number): Promise<number | null> {
  const own = isAdmin(user) ? null : await sdb.staff.findFirst({ where: { userId: user.id, isActive: true }, select: { id: true } });
  if (!isAdmin(user) && !own) return null;
  const a = await sdb.teacherSubjectAssignment.findFirst({ where: { sectionId, subjectId, session: { isCurrent: true }, ...(own ? { staffId: own.id } : {}) }, select: { sessionId: true } });
  return a?.sessionId ?? null;
}

/** Write (or change) a plan; it stays a draft until handed in. */
export async function saveLessonPlan(sdb: SchoolDb, schoolId: number, user: Writer, input: LessonPlanInput): Promise<Result<{ id: number }>> {
  const sessionId = await slotFor(sdb, user, input.sectionId, input.subjectId);
  if (!sessionId) return fail("notYours");
  const date = dateOnly(input.date);
  const fields = { topic: input.topic, outcomes: input.outcomes, method: input.method, materials: input.materials, assessment: input.assessment };
  const now = await sdb.lessonPlan.findFirst({ where: { sectionId: input.sectionId, subjectId: input.subjectId, kind: input.kind, date }, select: { id: true, status: true } });
  if (now) {
    if (!canEdit(now.status as LessonPlanStatus)) return fail("locked");
    await sdb.lessonPlan.update({ where: { id: now.id }, data: fields });
    return { ok: true, id: now.id };
  }
  const made = await sdb.lessonPlan.create({ data: { schoolId, sessionId, sectionId: input.sectionId, subjectId: input.subjectId, kind: input.kind, date, authorId: user.id, ...fields }, select: { id: true } });
  return { ok: true, id: made.id };
}

/** A plan this person may write, with its status. */
async function ownPlan(sdb: SchoolDb, user: Writer, id: number) {
  const p = await sdb.lessonPlan.findFirst({ where: { id }, select: { id: true, status: true, sectionId: true, subjectId: true } });
  if (!p) return null;
  return (await slotFor(sdb, user, p.sectionId, p.subjectId)) ? p : null;
}

/** Hand it in: to the reviewer, or straight to the families when the school needs no approval. */
export async function submitLessonPlan(sdb: SchoolDb, user: Writer, id: number, now = new Date()): Promise<Result<{ status: LessonPlanStatus }>> {
  const p = await ownPlan(sdb, user, id);
  if (!p) return fail("notFound");
  if (!canEdit(p.status as LessonPlanStatus)) return fail("locked");
  const status = statusOnSubmit((await lessonPlanSettings(sdb)).approval);
  await sdb.lessonPlan.update({ where: { id }, data: { status, submittedAt: now, reviewNote: null, ...(status === "PUBLISHED" ? { publishedAt: now } : {}) } });
  return { ok: true, status };
}

/** The reviewer (lessonPlan.approve, checked by the caller): approve → published; return → with a note. */
export async function reviewLessonPlan(sdb: SchoolDb, reviewerId: number, id: number, decision: "approve" | "return", note: string, now = new Date()): Promise<Result<{ status: LessonPlanStatus }>> {
  const p = await sdb.lessonPlan.findFirst({ where: { id }, select: { id: true, status: true } });
  if (!p) return fail("notFound");
  const r = review(p.status as LessonPlanStatus, decision, note);
  if (!r.ok) return fail(r.error);
  await sdb.lessonPlan.update({ where: { id }, data: { status: r.status, reviewedById: reviewerId, reviewedAt: now, reviewNote: note.trim().slice(0, 500) || null, ...(r.status === "PUBLISHED" ? { publishedAt: now } : {}) } });
  return { ok: true, status: r.status };
}

// ── T15.2 the teacher's page ────────────────────────────────────────────

const DAY_OF_INDEX = ["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"] as const;
type DayCode = (typeof DAY_OF_INDEX)[number];
const planFields = { id: true, status: true, topic: true, reviewNote: true, kind: true, date: true, sectionId: true, subjectId: true } as const;

/**
 * One week for this person: their section-subject pairs, and per pair either the week's plan
 * (WEEKLY) or each school day with whether the routine has that class then and its plan (DAILY).
 * A section without any routine yet: every school day can take a plan.
 */
export async function weekBoard(sdb: SchoolDb, user: Writer, saturday: string) {
  const settings = await lessonPlanSettings(sdb);
  const slots = await writableSlots(sdb, user);
  const setting = await sdb.schoolSetting.findFirst({ select: { weeklyHolidays: true } });
  const off = new Set((setting?.weeklyHolidays as string[] | undefined) ?? []);
  const days = weekDaysOf(saturday).map((date, i) => ({ date, day: DAY_OF_INDEX[i] as DayCode })).filter((d) => !off.has(d.day));
  const sectionIds = [...new Set(slots.map((s) => s.sectionId))];
  const [periods, plans] = await Promise.all([
    sdb.routinePeriod.findMany({ where: { sectionId: { in: sectionIds }, sessionId: { in: [...new Set(slots.map((s) => s.sessionId))] } }, select: { sectionId: true, subjectId: true, day: true } }),
    sdb.lessonPlan.findMany({ where: { sectionId: { in: sectionIds }, kind: settings.mode, date: { gte: dateOnly(saturday), lte: dateOnly(weekDaysOf(saturday)[6]) } }, select: planFields }),
  ]);
  const hasRoutine = new Set(periods.map((p) => p.sectionId));
  const classOn = new Set(periods.map((p) => `${p.sectionId}:${p.subjectId}:${p.day}`));
  const planAt = (sectionId: number, subjectId: number, ymd: string) => plans.find((p) => p.sectionId === sectionId && p.subjectId === subjectId && p.date.toISOString().slice(0, 10) === ymd) ?? null;
  return {
    settings,
    days,
    rows: slots.map((s) => ({
      ...s,
      week: settings.mode === "WEEKLY" ? planAt(s.sectionId, s.subjectId, saturday) : null,
      daily: settings.mode === "DAILY" ? days.map((d) => ({ ...d, hasClass: !hasRoutine.has(s.sectionId) || classOn.has(`${s.sectionId}:${s.subjectId}:${d.day}`), plan: planAt(s.sectionId, s.subjectId, d.date) })) : [],
    })),
  };
}

const weekDaysOf = (saturday: string) => Array.from({ length: 7 }, (_, i) => new Date(dateOnly(saturday).getTime() + i * 86_400_000).toISOString().slice(0, 10));

/** What the editor needs: the pair (if theirs), its plan for that date, the one before, the other sections they teach it in. */
export async function planEditor(sdb: SchoolDb, user: Writer, input: { sectionId: number; subjectId: number; kind: LessonPlanKind; date: string }) {
  const slots = await writableSlots(sdb, user);
  const slot = slots.find((s) => s.sectionId === input.sectionId && s.subjectId === input.subjectId);
  if (!slot) return null;
  const full = { ...planFields, outcomes: true, method: true, materials: true, assessment: true, taught: true, submittedAt: true, reviewedAt: true, publishedAt: true } as const;
  const [plan, previous] = await Promise.all([
    sdb.lessonPlan.findFirst({ where: { sectionId: input.sectionId, subjectId: input.subjectId, kind: input.kind, date: dateOnly(input.date) }, select: full }),
    sdb.lessonPlan.findFirst({ where: { sectionId: input.sectionId, subjectId: input.subjectId, kind: input.kind, date: { lt: dateOnly(input.date) } }, orderBy: { date: "desc" }, select: { date: true, topic: true, outcomes: true, method: true, materials: true, assessment: true } }),
  ]);
  return { slot, plan, previous, otherSections: slots.filter((s) => s.subjectId === input.subjectId && s.sectionId !== input.sectionId) };
}

/** The same plan for other sections of the same subject (each must be theirs and still editable there). */
export async function copyToSections(sdb: SchoolDb, schoolId: number, user: Writer, input: LessonPlanInput, sectionIds: number[]) {
  let copied = 0;
  let skipped = 0;
  for (const sectionId of [...new Set(sectionIds)].filter((id) => id !== input.sectionId).slice(0, 20)) {
    const r = await saveLessonPlan(sdb, schoolId, user, { ...input, sectionId });
    if (r.ok) copied++;
    else skipped++;
  }
  return { copied, skipped };
}

/** The school's choices (an approver, checked by the caller). Logged. */
export async function saveLessonPlanSettings(sdb: SchoolDb, schoolId: number, actorId: number, input: { mode: LessonPlanKind; approval: boolean; showFull: boolean }) {
  const before = await lessonPlanSettings(sdb);
  const data = { lessonPlanMode: input.mode, lessonPlanApproval: input.approval, lessonPlanShowFull: input.showFull };
  await sdb.$transaction(async (tx) => {
    await tx.schoolSetting.updateMany({ data });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SchoolSetting", entityId: schoolId, before: { lessonPlanMode: before.mode, lessonPlanApproval: before.approval, lessonPlanShowFull: before.showFull }, after: data });
  });
}
