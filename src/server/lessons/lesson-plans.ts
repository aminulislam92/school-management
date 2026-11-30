// Class plans (T15.1–T15.6), always through `sdb`. Who writes what: a teacher only their own subjects in
// their sections this year (TeacherSubjectAssignment, current session); an admin any subject that
// has a teacher this year. A plan is kept per section, subject, kind and date (a week's Saturday);
// saving again changes the same one while the writer may still edit it (services/lesson-plan.ts).
import "server-only";
import type { Role } from "@prisma/client";
import { dateOnly } from "@/lib/dates";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/notify";
import type { SchoolDb } from "@/server/db/school-db";
import { canEdit, canMarkTaught, forFamilies, type LessonPlanInput, type LessonPlanKind, type LessonPlanStatus, nextClassDate, review, statusOnSubmit, type TaughtInput, teacherReport, withCarried } from "@/server/services/lesson-plan";

export type Writer = { id: number; roles: readonly Role[] };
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
      sessionId: true, sectionId: true, subjectId: true, staffId: true,
      section: { select: { name: true, class: { select: { order: true, nameBn: true, nameEn: true } } } },
      subject: { select: { code: true, nameBn: true, nameEn: true } },
      staff: { select: { nameBn: true, nameEn: true } },
    },
  });
  return rows.sort((a, b) => a.section.class.order - b.section.class.order || a.section.name.localeCompare(b.section.name) || a.subject.code.localeCompare(b.subject.code));
}

/** This year's session for the pair, if this person may plan it; null otherwise. */
export async function slotFor(sdb: SchoolDb, user: Writer, sectionId: number, subjectId: number): Promise<number | null> {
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

/** Hand it in: to the reviewer, or straight to the families when the school needs no approval. Reviewers are told (T15.3). */
export async function submitLessonPlan(sdb: SchoolDb, user: Writer, id: number, now = new Date()): Promise<Result<{ status: LessonPlanStatus }>> {
  const p = await ownPlan(sdb, user, id);
  if (!p) return fail("notFound");
  if (!canEdit(p.status as LessonPlanStatus)) return fail("locked");
  const status = statusOnSubmit((await lessonPlanSettings(sdb)).approval);
  const label = await planLabel(sdb, id);
  const name = await personName(sdb, user.id);
  const changed = await sdb.$transaction(async (tx) => {
    const r = await tx.lessonPlan.updateMany({ where: { id, status: { in: ["DRAFT", "RETURNED"] } }, data: { status, submittedAt: now, reviewNote: null, ...(status === "PUBLISHED" ? { publishedAt: now } : {}) } });
    if (r.count === 1 && status === "SUBMITTED" && label) {
      await notify(tx, { schoolId: label.schoolId, to: { permission: "lessonPlan.approve", except: user.id }, kind: "lessonPlan.submitted", params: { name, subject: label.subject, section: label.section }, link: `/admin/lesson-plans/review/${id}`, refKey: `lesson-plan:${id}:${now.getTime()}`, at: now });
    }
    return r.count;
  });
  if (changed !== 1) return fail("locked"); // someone else handed it in a moment ago
  return { ok: true, status };
}

/**
 * The reviewer (lessonPlan.approve, checked by the caller): approve → published; return → with a
 * note. Only a plan still waiting (two reviewers at once: the second gets "notWaiting"). The plan's
 * writer and the section's teacher of that subject are told (T15.3).
 */
export async function reviewLessonPlan(sdb: SchoolDb, reviewerId: number, id: number, decision: "approve" | "return", note: string, now = new Date()): Promise<Result<{ status: LessonPlanStatus }>> {
  const p = await sdb.lessonPlan.findFirst({ where: { id }, select: { id: true, status: true } });
  if (!p) return fail("notFound");
  const r = review(p.status as LessonPlanStatus, decision, note);
  if (!r.ok) return fail(r.error);
  const label = await planLabel(sdb, id);
  const changed = await sdb.$transaction(async (tx) => {
    const u = await tx.lessonPlan.updateMany({ where: { id, status: "SUBMITTED" }, data: { status: r.status, reviewedById: reviewerId, reviewedAt: now, reviewNote: note.trim().slice(0, 500) || null, ...(r.status === "PUBLISHED" ? { publishedAt: now } : {}) } });
    if (u.count === 1 && label) {
      await notify(tx, { schoolId: label.schoolId, to: { userIds: label.writers, except: reviewerId }, kind: "lessonPlan.reviewed", params: { status: r.status, subject: label.subject, section: label.section }, link: label.editLink, refKey: `lesson-plan-reviewed:${id}:${now.getTime()}`, at: now });
    }
    return u.count;
  });
  if (changed !== 1) return fail("notWaiting");
  return { ok: true, status: r.status };
}

// ── T15.3 review ────────────────────────────────────────────────────────

const labelSelect = {
  id: true, schoolId: true, sessionId: true, kind: true, date: true, sectionId: true, subjectId: true, authorId: true,
  section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } },
  subject: { select: { code: true, nameBn: true, nameEn: true } },
} as const;

/** A plan's names for a notification (Bangla, as the bell shows them), who writes it, and its editor link. */
async function planLabel(sdb: SchoolDb, id: number) {
  const p = await sdb.lessonPlan.findFirst({ where: { id }, select: labelSelect });
  if (!p) return null;
  const teachers = await sdb.teacherSubjectAssignment.findMany({ where: { sessionId: p.sessionId, sectionId: p.sectionId, subjectId: p.subjectId }, select: { staff: { select: { userId: true } } } });
  const ymd = p.date.toISOString().slice(0, 10);
  return {
    schoolId: p.schoolId,
    subject: p.subject.nameBn || p.subject.nameEn,
    section: `${p.section.class.nameBn || p.section.class.nameEn} ${p.section.name}`,
    writers: [...new Set([p.authorId, ...teachers.flatMap((t) => (t.staff.userId ? [t.staff.userId] : []))])],
    editLink: `/admin/lesson-plans/edit?section=${p.sectionId}&subject=${p.subjectId}&kind=${p.kind}&date=${ymd}`,
  };
}

/** A person's name for others to read: their staff record, else the login's own name or address. */
async function personName(sdb: SchoolDb, userId: number) {
  const u = await sdb.user.findFirst({ where: { id: userId }, select: { displayName: true, email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } });
  return u?.staff?.nameBn || u?.staff?.nameEn || u?.displayName || u?.email || u?.phone || "—";
}

const authorSelect = { displayName: true, email: true, staff: { select: { nameBn: true, nameEn: true } } } as const;

/** How many plans wait for a reviewer (the dashboard). */
export const waitingCount = (sdb: SchoolDb) => sdb.lessonPlan.count({ where: { status: "SUBMITTED" } });

/** The plans waiting for a reviewer, oldest hand-in first. */
export async function waitingPlans(sdb: SchoolDb, take = 200) {
  return sdb.lessonPlan.findMany({
    where: { status: "SUBMITTED" },
    orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
    take,
    select: { ...labelSelect, topic: true, submittedAt: true, author: { select: authorSelect } },
  });
}

/** One plan for the reviewer, with the next one waiting after it. */
export async function planForReview(sdb: SchoolDb, id: number) {
  const plan = await sdb.lessonPlan.findFirst({
    where: { id },
    select: {
      ...labelSelect, topic: true, outcomes: true, method: true, materials: true, assessment: true, status: true,
      reviewNote: true, submittedAt: true, reviewedAt: true, publishedAt: true,
      author: { select: authorSelect }, reviewedBy: { select: authorSelect },
    },
  });
  if (!plan) return null;
  const next = await sdb.lessonPlan.findFirst({ where: { status: "SUBMITTED", id: { not: id } }, orderBy: [{ submittedAt: "asc" }, { id: "asc" }], select: { id: true } });
  return { plan, nextId: next?.id ?? null };
}

// ── T15.2 the teacher's page ────────────────────────────────────────────

const DAY_OF_INDEX = ["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"] as const;
type DayCode = (typeof DAY_OF_INDEX)[number];
const planFields = { id: true, status: true, topic: true, reviewNote: true, kind: true, date: true, sectionId: true, subjectId: true, taught: true } as const;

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
  const full = { ...planFields, outcomes: true, method: true, materials: true, assessment: true, taughtNote: true, submittedAt: true, reviewedAt: true, publishedAt: true } as const;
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

// ── T15.4 families ──────────────────────────────────────────────────────

/**
 * A section's published plans for one week, as families may see them (the school decides whether
 * they see the whole plan or only the topic and outcomes). Both kinds: the week's own plan and
 * each day's. By subject, then date.
 */
export async function familyWeekPlans(sdb: SchoolDb, sectionId: number, saturday: string) {
  const { showFull } = await lessonPlanSettings(sdb);
  const rows = await sdb.lessonPlan.findMany({
    where: { sectionId, status: "PUBLISHED", date: { gte: dateOnly(saturday), lte: dateOnly(weekDaysOf(saturday)[6]) } },
    select: { id: true, kind: true, date: true, topic: true, outcomes: true, method: true, materials: true, assessment: true, subject: { select: { code: true, nameBn: true, nameEn: true } } },
  });
  rows.sort((a, b) => a.subject.code.localeCompare(b.subject.code) || a.date.getTime() - b.date.getTime());
  return { showFull, plans: rows.map((r) => ({ id: r.id, kind: r.kind as LessonPlanKind, date: r.date.toISOString().slice(0, 10), subject: r.subject, ...forFamilies(r, showFull) })) };
}

/** The sections with published plans in that week, and how many subjects each has. */
export async function sectionsWithPlans(sdb: SchoolDb, saturday: string) {
  const rows = await sdb.lessonPlan.findMany({
    where: { status: "PUBLISHED", date: { gte: dateOnly(saturday), lte: dateOnly(weekDaysOf(saturday)[6]) } },
    select: { sectionId: true, subjectId: true },
  });
  const per = new Map<number, Set<number>>();
  for (const r of rows) per.set(r.sectionId, (per.get(r.sectionId) ?? new Set()).add(r.subjectId));
  return [...per].map(([sectionId, subjects]) => ({ sectionId, subjects: subjects.size }));
}

// ── T15.5 after the class ───────────────────────────────────────────────

export type Carried = { date: string; how: "created" | "added" | "locked" | "none" };

/**
 * How the class went (a writer of the pair, a handed-in plan whose day has begun; it can be
 * changed later). Partly or not done can carry the rest into the next class's plan: a new draft
 * there, or on top of its method while that plan can still be changed (a handed-in one is left
 * alone: "locked"). `carriedText` is the line written there, in the school's words.
 */
export async function markTaught(
  sdb: SchoolDb, schoolId: number, user: Writer, id: number, input: TaughtInput, today: string,
  carriedText: (topic: string, note: string) => string,
): Promise<Result<{ carried: Carried | null }>> {
  const p = await sdb.lessonPlan.findFirst({ where: { id }, select: { id: true, status: true, kind: true, date: true, sessionId: true, sectionId: true, subjectId: true, topic: true } });
  if (!p || !(await slotFor(sdb, user, p.sectionId, p.subjectId))) return fail("notFound");
  const ymd = p.date.toISOString().slice(0, 10);
  if (!canMarkTaught(p.status as LessonPlanStatus, ymd, today)) return fail("notYet");
  await sdb.lessonPlan.update({ where: { id }, data: { taught: input.taught, taughtNote: input.note } });
  if (!input.carry || !input.note) return { ok: true, carried: null };

  const kind = p.kind as LessonPlanKind;
  const setting = await sdb.schoolSetting.findFirst({ select: { weeklyHolidays: true } });
  const off = new Set((setting?.weeklyHolidays as string[] | undefined) ?? []);
  const periods = await sdb.routinePeriod.findMany({ where: { sessionId: p.sessionId, sectionId: p.sectionId }, select: { day: true, subjectId: true } });
  const classDays = periods.length ? new Set(periods.filter((x) => x.subjectId === p.subjectId).map((x) => x.day as string)) : null;
  const next = nextClassDate(kind, ymd, off, classDays);
  if (!next) return { ok: true, carried: { date: "", how: "none" } };
  const line = carriedText(p.topic, input.note);
  const there = await sdb.lessonPlan.findFirst({ where: { sectionId: p.sectionId, subjectId: p.subjectId, kind, date: dateOnly(next) }, select: { id: true, status: true, method: true } });
  if (!there) {
    await sdb.lessonPlan.create({ data: { schoolId, sessionId: p.sessionId, sectionId: p.sectionId, subjectId: p.subjectId, kind, date: dateOnly(next), authorId: user.id, topic: p.topic, method: line } });
    return { ok: true, carried: { date: next, how: "created" } };
  }
  if (!canEdit(there.status as LessonPlanStatus)) return { ok: true, carried: { date: next, how: "locked" } };
  await sdb.lessonPlan.update({ where: { id: there.id }, data: { method: withCarried(there.method, line) } });
  return { ok: true, carried: { date: next, how: "added" } };
}

// ── T15.6 the head teacher's report, the week's PDF ─────────────────────

/** Every teacher this year with their tally for the week (an approver; the same board an admin sees), lowest hand-in first. */
export async function lessonPlanReport(sdb: SchoolDb, user: Writer, saturday: string) {
  const board = await weekBoard(sdb, user, saturday);
  const tally = teacherReport(board.rows.map((r) => ({
    staffId: r.staffId,
    due: board.settings.mode === "WEEKLY" ? 1 : r.daily.filter((d) => d.hasClass).length,
    plans: board.settings.mode === "WEEKLY" ? (r.week ? [r.week] : []) : r.daily.flatMap((d) => (d.plan ? [d.plan] : [])),
  })));
  const staff = new Map(board.rows.map((r) => [r.staffId, r.staff]));
  const sections = new Map(board.rows.map((r) => [r.sectionId, r.section]));
  return {
    mode: board.settings.mode,
    teachers: [...tally].map(([staffId, t]) => ({ staffId, staff: staff.get(staffId)!, ...t })).sort((a, b) => a.handedIn / (a.due || 1) - b.handedIn / (b.due || 1) || a.staff.nameEn.localeCompare(b.staff.nameEn)),
    sections: [...sections].map(([sectionId, section]) => ({ sectionId, section })),
  };
}

/** May this person print the section's week: an approver, or a teacher of some subject there this year. */
export async function mayPrintSection(sdb: SchoolDb, user: Writer & { canApprove: boolean }, sectionId: number) {
  if (user.canApprove) return (await sdb.section.count({ where: { id: sectionId } })) === 1;
  return (await writableSlots(sdb, user)).some((s) => s.sectionId === sectionId);
}

/** A section's published plans for one week, whole, with each subject's teacher: for the signed PDF. */
export async function sectionWeekForPrint(sdb: SchoolDb, sectionId: number, saturday: string) {
  const section = await sdb.section.findFirst({ where: { id: sectionId }, select: { name: true, class: { select: { nameBn: true, nameEn: true } } } });
  if (!section) return null;
  const [rows, teachers] = await Promise.all([
    sdb.lessonPlan.findMany({
      where: { sectionId, status: "PUBLISHED", date: { gte: dateOnly(saturday), lte: dateOnly(weekDaysOf(saturday)[6]) } },
      select: { id: true, kind: true, date: true, topic: true, outcomes: true, method: true, materials: true, assessment: true, taught: true, subjectId: true, subject: { select: { code: true, nameBn: true, nameEn: true } } },
    }),
    sdb.teacherSubjectAssignment.findMany({ where: { sectionId, session: { isCurrent: true } }, select: { subjectId: true, staff: { select: { nameBn: true, nameEn: true } } } }),
  ]);
  rows.sort((a, b) => a.subject.code.localeCompare(b.subject.code) || a.date.getTime() - b.date.getTime());
  const teacherOf = new Map(teachers.map((t) => [t.subjectId, t.staff]));
  return {
    section,
    plans: rows.map((r) => ({ ...r, kind: r.kind as LessonPlanKind, date: r.date.toISOString().slice(0, 10), teacher: teacherOf.get(r.subjectId) ?? null })),
  };
}
