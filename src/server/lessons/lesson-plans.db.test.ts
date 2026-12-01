// npm run test:db — class plans (T15.1): a teacher plans only their own subjects in their
// sections this year, an admin any taught one; a weekly plan is kept under its Saturday, one per
// section-subject-week; handed in → waits for approval (or is published at once when the school
// needs none); approved → published and fixed; returned → editable again; another school's not found.
// T15.2: the school's choices (logged once per change); the week board (weekly: one cell per pair;
// daily: school days only, and only the routine's days for a section that has a routine); the
// editor (theirs only, the plan before, the other sections); the same plan for other sections.
// T15.3: the waiting list (oldest hand-in first, "next"); handing in tells the approvers, a decision
// tells the plan's writer and the section's teacher (never the one who did it); decided once only.
// T15.4: families see only published plans of their section, whole or topic + outcomes as the
// school decides; the evening job tells each studying child's logins once per week.
// T15.5: after the class (a writer, a handed-in plan whose day began); the rest into the next
// class: a new draft, or added on top while it can be changed, never into a handed-in one.
// T15.6: the head teacher's report per teacher; who may print a section's week; what is printed.
// T15.7: homework — given only for one's own pair (the families told once), changed by them only,
// its file (a PDF or picture, replaced), taken back (off the portal, the bell's note gone).
// T15.8: the teacher's ticks (every studying student gets a row), the child's own in the portal; the demo.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { parseLessonPlanForm } from "@/server/services/lesson-plan";
import { getFileStore } from "@/server/storage";
import { fillLessonPlansDemo } from "@/server/demo/lesson-plans-demo";
import { cancelHomework, createHomework, familyHomework, homeworkList, homeworkRoster, saveHomeworkChecks, setHomeworkFile, updateHomework } from "./homework";
import { runLessonPlanNotices } from "./lesson-plan-job";
import { copyToSections, familyWeekPlans, lessonPlanReport, markTaught, mayPrintSection, sectionWeekForPrint, sectionsWithPlans, lessonPlanSettings, planEditor, planForReview, reviewLessonPlan, saveLessonPlan, saveLessonPlanSettings, submitLessonPlan, waitingCount, waitingPlans, weekBoard, writableSlots } from "./lesson-plans";

const run = Date.now().toString(36);
let S: number;
let other: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const teacher = () => ({ id: id.teacherUser, roles: ["TEACHER" as const] });
const other_teacher = () => ({ id: id.otherTeacherUser, roles: ["TEACHER" as const] });
const admin = () => ({ id: id.adminUser, roles: ["ADMIN" as const] });
const plan = (o: Record<string, string> = {}) => {
  const r = parseLessonPlanForm((k) => ({ kind: "WEEKLY", date: "2026-11-25", sectionId: String(id.secA), subjectId: String(id.math), topic: "ভগ্নাংশ", outcomes: "যোগ করতে পারবে", method: "", materials: "", assessment: "", ...o })[k] ?? null);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `lp-${run}`, nameBn: "পাঠ স্কুল", nameEn: "Plan School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `lp2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  await db.schoolSetting.create({ data: { schoolId: S, weeklyHolidays: ["FRI"] } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 9 } })).id;
  id.secA = (await db.section.create({ data: { schoolId: S, classId: id.cls, name: "ক" } })).id;
  id.secB = (await db.section.create({ data: { schoolId: S, classId: id.cls, name: "খ" } })).id;
  id.math = (await db.subject.create({ data: { schoolId: S, nameBn: "গণিত", nameEn: "Math", code: "109" } })).id;
  id.bangla = (await db.subject.create({ data: { schoolId: S, nameBn: "বাংলা", nameEn: "Bangla", code: "101" } })).id;
  const person = async (key: string, roles: ("ADMIN" | "TEACHER")[], phone: string) => {
    id[`${key}User`] = (await db.user.create({ data: { schoolId: S, email: `${key}-${run}@x.test`, roles: { create: roles.map((role) => ({ role })) } } })).id;
    if (roles.includes("TEACHER")) id[`${key}Staff`] = (await db.staff.create({ data: { schoolId: S, nameEn: key, designation: "Teacher", phone, userId: id[`${key}User`] } })).id;
  };
  await person("teacher", ["TEACHER"], "01711888001");
  await person("otherTeacher", ["TEACHER"], "01711888002");
  await person("admin", ["ADMIN"], "");
  // the teacher: math in ক; the other teacher: bangla in ক and math in খ
  await db.teacherSubjectAssignment.createMany({ data: [
    { sessionId: id.session, sectionId: id.secA, subjectId: id.math, staffId: id.teacherStaff },
    { sessionId: id.session, sectionId: id.secA, subjectId: id.bangla, staffId: id.otherTeacherStaff },
    { sessionId: id.session, sectionId: id.secB, subjectId: id.math, staffId: id.otherTeacherStaff },
  ] });
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.notification.deleteMany({ where });
  await db.homeworkCheck.deleteMany({ where });
  for (const h of await db.homework.findMany({ where, select: { fileKey: true } })) if (h.fileKey) await getFileStore().delete(h.fileKey).catch(() => {});
  await db.homework.deleteMany({ where });
  await db.lessonPlan.deleteMany({ where });
  await db.routinePeriod.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.studentGuardian.deleteMany({ where: { student: where } });
  await db.student.deleteMany({ where });
  await db.guardian.deleteMany({ where });
  await db.teacherSubjectAssignment.deleteMany({ where: { sessionId: id.session } });
  await db.staff.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.subject.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  for (const s of [S, other]) await db.school.delete({ where: { id: s } });
});

describe("class plans (T15.1)", () => {
  it("what each one may plan: a teacher their own subjects, an admin every taught one", async () => {
    expect((await writableSlots(sdb(), teacher())).map((s) => s.subject.code)).toEqual(["109"]);
    expect((await writableSlots(sdb(), admin())).length).toBe(3);
    expect(await saveLessonPlan(sdb(), S, teacher(), plan({ subjectId: String(id.bangla) }))).toEqual({ ok: false, error: "notYours" });
    expect(await saveLessonPlan(sdb(), S, teacher(), plan({ sectionId: String(id.secB) }))).toEqual({ ok: false, error: "notYours" });
    expect(await saveLessonPlan(forSchool(other), other, teacher(), plan())).toEqual({ ok: false, error: "notYours" }); // through another school
  });

  it("a weekly plan is kept under its Saturday; saving again in the same week changes the same one", async () => {
    const a = await saveLessonPlan(sdb(), S, teacher(), plan());
    const b = await saveLessonPlan(sdb(), S, teacher(), plan({ date: "2026-11-27", topic: "ভগ্নাংশের যোগ" }));
    expect(a.ok && b.ok && a.id === b.id).toBe(true);
    const row = await db.lessonPlan.findFirstOrThrow({ where: { schoolId: S } });
    expect([row.date.toISOString().slice(0, 10), row.topic, row.status, row.authorId]).toEqual(["2026-11-21", "ভগ্নাংশের যোগ", "DRAFT", id.teacherUser]);
  });

  it("handed in → waits; returned with a note → editable again; approved → published and fixed", async () => {
    const p = await db.lessonPlan.findFirstOrThrow({ where: { schoolId: S } });
    expect(await submitLessonPlan(sdb(), other_teacher(), p.id)).toEqual({ ok: false, error: "notFound" }); // not theirs
    expect(await submitLessonPlan(sdb(), teacher(), p.id)).toEqual({ ok: true, status: "SUBMITTED" });
    expect(await saveLessonPlan(sdb(), S, teacher(), plan())).toEqual({ ok: false, error: "locked" });
    expect(await reviewLessonPlan(sdb(), id.adminUser, p.id, "return", "")).toEqual({ ok: false, error: "note" });
    expect(await reviewLessonPlan(sdb(), id.adminUser, p.id, "return", "শিখনফল স্পষ্ট করুন")).toEqual({ ok: true, status: "RETURNED" });
    expect((await saveLessonPlan(sdb(), S, teacher(), plan({ outcomes: "দুটি ভগ্নাংশ যোগ করতে পারবে" }))).ok).toBe(true);
    expect(await submitLessonPlan(sdb(), teacher(), p.id)).toEqual({ ok: true, status: "SUBMITTED" });
    expect(await reviewLessonPlan(sdb(), id.adminUser, p.id, "approve", "")).toEqual({ ok: true, status: "PUBLISHED" });
    const done = await db.lessonPlan.findUniqueOrThrow({ where: { id: p.id } });
    expect([done.status, done.reviewedById, done.publishedAt !== null, done.reviewNote]).toEqual(["PUBLISHED", id.adminUser, true, null]);
    expect(await saveLessonPlan(sdb(), S, teacher(), plan())).toEqual({ ok: false, error: "locked" });
    expect(await reviewLessonPlan(forSchool(other), id.adminUser, p.id, "approve", "")).toEqual({ ok: false, error: "notFound" });
  });

  it("a school without approval: handing in publishes at once", async () => {
    await db.schoolSetting.update({ where: { schoolId: S }, data: { lessonPlanApproval: false, lessonPlanMode: "DAILY" } });
    expect(await lessonPlanSettings(sdb())).toEqual({ mode: "DAILY", approval: false, showFull: false });
    const d = await saveLessonPlan(sdb(), S, admin(), plan({ kind: "DAILY", date: "2026-11-24", sectionId: String(id.secB) }));
    expect(d.ok).toBe(true);
    if (d.ok) expect(await submitLessonPlan(sdb(), admin(), d.id)).toEqual({ ok: true, status: "PUBLISHED" });
  });
});

describe("the teacher's page (T15.2)", () => {
  const ymd = (d: Date | undefined) => d?.toISOString().slice(0, 10);

  it("the school's choices are saved and logged, once per change", async () => {
    await saveLessonPlanSettings(sdb(), S, id.adminUser, { mode: "WEEKLY", approval: true, showFull: true });
    expect(await lessonPlanSettings(sdb())).toEqual({ mode: "WEEKLY", approval: true, showFull: true });
    await saveLessonPlanSettings(sdb(), S, id.adminUser, { mode: "WEEKLY", approval: true, showFull: true });
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: "SchoolSetting" } });
    expect(logs).toHaveLength(1);
    expect(logs[0].after).toEqual({ lessonPlanMode: "WEEKLY", lessonPlanApproval: true, lessonPlanShowFull: true });
  });

  it("weekly board: the school days, one cell per pair with that week's plan", async () => {
    const t = await weekBoard(sdb(), teacher(), "2026-11-21");
    expect(t.days.map((d) => d.day)).toEqual(["SAT", "SUN", "MON", "TUE", "WED", "THU"]); // Friday is off
    expect(t.rows.map((r) => [r.sectionId, r.subject.code, r.week?.status])).toEqual([[id.secA, "109", "PUBLISHED"]]);
    expect((await weekBoard(sdb(), teacher(), "2026-11-28")).rows[0].week).toBeNull();
    expect((await weekBoard(sdb(), admin(), "2026-11-21")).rows).toHaveLength(3);
  });

  it("daily board: a section with a routine only on its days; one without, every school day", async () => {
    await saveLessonPlanSettings(sdb(), S, id.adminUser, { mode: "DAILY", approval: true, showFull: true });
    await db.routinePeriod.create({ data: { schoolId: S, sessionId: id.session, sectionId: id.secB, day: "TUE", periodNo: 1, startTime: "08:00", endTime: "08:40", subjectId: id.math } });
    const b = await weekBoard(sdb(), admin(), "2026-11-21");
    const row = (sec: number, sub: number) => b.rows.find((r) => r.sectionId === sec && r.subjectId === sub)!;
    expect(row(id.secB, id.math).daily.filter((d) => d.hasClass).map((d) => d.date)).toEqual(["2026-11-24"]);
    expect(row(id.secB, id.math).daily.find((d) => d.date === "2026-11-24")?.plan?.status).toBe("PUBLISHED");
    expect(row(id.secA, id.math).daily.every((d) => d.hasClass)).toBe(true);
    expect(row(id.secA, id.math).week).toBeNull();
    await saveLessonPlanSettings(sdb(), S, id.adminUser, { mode: "WEEKLY", approval: true, showFull: false });
  });

  it("editor: only a pair of theirs; the plan before it; the other sections with that subject", async () => {
    expect(await planEditor(sdb(), teacher(), { sectionId: id.secB, subjectId: id.math, kind: "WEEKLY", date: "2026-11-28" })).toBeNull();
    const t = await planEditor(sdb(), teacher(), { sectionId: id.secA, subjectId: id.math, kind: "WEEKLY", date: "2026-11-28" });
    expect([t?.plan, ymd(t?.previous?.date), t?.previous?.topic, t?.otherSections.length]).toEqual([null, "2026-11-21", "ভগ্নাংশ", 0]);
    const a = await planEditor(sdb(), admin(), { sectionId: id.secA, subjectId: id.math, kind: "WEEKLY", date: "2026-11-21" });
    expect([a?.plan?.status, a?.previous, a?.otherSections.map((s) => s.sectionId)]).toEqual(["PUBLISHED", null, [id.secB]]);
  });

  it("the same plan for other sections: only theirs, only while still editable, never the same section twice", async () => {
    const next = plan({ date: "2026-11-28", topic: "দশমিক" });
    expect(await copyToSections(sdb(), S, teacher(), next, [id.secB])).toEqual({ copied: 0, skipped: 1 }); // not theirs
    expect(await copyToSections(sdb(), S, admin(), next, [id.secB, id.secB, id.secA, 999999])).toEqual({ copied: 1, skipped: 1 });
    const copy = await db.lessonPlan.findFirstOrThrow({ where: { schoolId: S, sectionId: id.secB, kind: "WEEKLY", date: new Date("2026-11-28") } });
    expect([copy.topic, copy.status]).toEqual(["দশমিক", "DRAFT"]);
    await submitLessonPlan(sdb(), admin(), copy.id);
    expect(await copyToSections(sdb(), S, admin(), { ...next, topic: "বদল" }, [id.secB])).toEqual({ copied: 0, skipped: 1 }); // locked there
    expect((await db.lessonPlan.findUniqueOrThrow({ where: { id: copy.id } })).topic).toBe("দশমিক");
  });
});

describe("review (T15.3)", () => {
  const later = new Date(Date.now() + 60_000); // after the copy handed in above
  let mine = 0;
  let copyId = 0;
  const told = async (kind: string, refKey: string) =>
    (await db.notification.findMany({ where: { schoolId: S, kind, refKey: { startsWith: refKey } }, select: { userId: true, params: true, link: true } }));

  it("handing in: the waiting list, oldest first, with the next one; the approvers are told", async () => {
    const r = await saveLessonPlan(sdb(), S, teacher(), plan({ date: "2026-12-05", topic: "শতকরা" }));
    if (!r.ok) throw new Error(r.error);
    mine = r.id;
    expect(await submitLessonPlan(sdb(), teacher(), mine, later)).toEqual({ ok: true, status: "SUBMITTED" });
    copyId = (await db.lessonPlan.findFirstOrThrow({ where: { schoolId: S, sectionId: id.secB, kind: "WEEKLY", date: new Date("2026-11-28") } })).id;
    expect(await waitingCount(sdb())).toBe(2);
    expect((await waitingPlans(sdb())).map((p) => p.id)).toEqual([copyId, mine]);
    expect((await planForReview(sdb(), copyId))?.nextId).toBe(mine);
    expect((await planForReview(sdb(), mine))?.nextId).toBe(copyId);
    expect(await planForReview(forSchool(other), mine)).toBeNull();
    const n = await told("lessonPlan.submitted", `lesson-plan:${mine}:`);
    expect(n.map((x) => [x.userId, x.link])).toEqual([[id.adminUser, `/admin/lesson-plans/review/${mine}`]]);
    expect(n[0].params).toEqual({ name: "teacher", subject: "গণিত", section: "ষষ্ঠ ক" });
    expect(await told("lessonPlan.submitted", `lesson-plan:${copyId}:`)).toEqual([]); // the admin handed it in: not told of their own
  });

  it("approve → the writer is told, with the link to the plan; a second decision is refused", async () => {
    expect(await reviewLessonPlan(sdb(), id.adminUser, mine, "approve", "")).toEqual({ ok: true, status: "PUBLISHED" });
    const n = await told("lessonPlan.reviewed", `lesson-plan-reviewed:${mine}:`);
    expect(n.map((x) => [x.userId, x.link])).toEqual([[id.teacherUser, `/admin/lesson-plans/edit?section=${id.secA}&subject=${id.math}&kind=WEEKLY&date=2026-12-05`]]);
    expect(n[0].params).toEqual({ status: "PUBLISHED", subject: "গণিত", section: "ষষ্ঠ ক" });
    expect(await reviewLessonPlan(sdb(), id.adminUser, mine, "return", "আবার")).toEqual({ ok: false, error: "notWaiting" });
  });

  it("return with a note → the section's teacher is told (the writer was the reviewer)", async () => {
    expect(await reviewLessonPlan(sdb(), id.adminUser, copyId, "return", "উদাহরণ বাড়ান")).toEqual({ ok: true, status: "RETURNED" });
    const n = await told("lessonPlan.reviewed", `lesson-plan-reviewed:${copyId}:`);
    expect(n.map((x) => [x.userId, (x.params as { status: string }).status])).toEqual([[id.otherTeacherUser, "RETURNED"]]);
    expect(await waitingCount(sdb())).toBe(0);
    expect((await planForReview(sdb(), copyId))?.plan.reviewNote).toBe("উদাহরণ বাড়ান");
  });
});

describe("families (T15.4)", () => {
  it("only published plans of the section; the whole plan or only topic and outcomes", async () => {
    const p = await db.lessonPlan.findFirstOrThrow({ where: { schoolId: S, sectionId: id.secA, kind: "WEEKLY", date: new Date("2026-11-21") } });
    await db.lessonPlan.update({ where: { id: p.id }, data: { method: "দলগত কাজ" } });
    const part = await familyWeekPlans(sdb(), id.secA, "2026-11-21");
    expect(part.plans.map((x) => [x.kind, x.date, x.topic, x.outcomes, x.method])).toEqual([["WEEKLY", "2026-11-21", "ভগ্নাংশ", "দুটি ভগ্নাংশ যোগ করতে পারবে", null]]);
    await db.schoolSetting.update({ where: { schoolId: S }, data: { lessonPlanShowFull: true } });
    expect((await familyWeekPlans(sdb(), id.secA, "2026-11-21")).plans[0].method).toBe("দলগত কাজ");
    expect((await familyWeekPlans(sdb(), id.secB, "2026-11-21")).plans.map((x) => [x.kind, x.date])).toEqual([["DAILY", "2026-11-24"]]);
    expect((await familyWeekPlans(sdb(), id.secB, "2026-11-28")).plans).toEqual([]); // returned, not published
    expect((await familyWeekPlans(forSchool(other), id.secA, "2026-11-21")).plans).toEqual([]);
    expect((await sectionsWithPlans(sdb(), "2026-11-21")).sort((a, b) => a.sectionId - b.sectionId)).toEqual([{ sectionId: id.secA, subjects: 1 }, { sectionId: id.secB, subjects: 1 }]);
  });

  it("the evening job: each studying child's logins, once per week", async () => {
    const studentUser = (await db.user.create({ data: { schoolId: S, username: `lp-${run}-s1`, roles: { create: [{ role: "STUDENT" }] } } })).id;
    const guardianUser = (await db.user.create({ data: { schoolId: S, phone: "01711888101", roles: { create: [{ role: "GUARDIAN" }] } } })).id;
    const g = (await db.guardian.create({ data: { schoolId: S, name: "অভিভাবক", phone: "01711888101", userId: guardianUser } })).id;
    const kid = await db.student.create({ data: { schoolId: S, studentCode: `lp-${run}-1`, nameBn: "রাফি", nameEn: "Rafi", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01"), userId: studentUser } });
    await db.studentGuardian.create({ data: { studentId: kid.id, guardianId: g, relation: "FATHER", isPrimary: true } });
    const e = await db.enrollment.create({ data: { schoolId: S, studentId: kid.id, sessionId: id.session, classId: id.cls, sectionId: id.secA, roll: 1 } });
    const now = new Date("2026-11-20T12:00:00Z"); // Friday 18:00 in Dhaka
    const r = await runLessonPlanNotices("2026-11-20", now, [S, other]);
    expect(r.week).toBe("2026-11-21");
    expect(r.schools.map((x) => [x.sections, x.told])).toEqual([[2, 2]]); // ক: the child and the guardian; খ: nobody studies there
    const n = await db.notification.findMany({ where: { schoolId: S, kind: "lessonPlan.week" }, select: { userId: true, params: true, link: true, refKey: true }, orderBy: { userId: "asc" } });
    expect(n.map((x) => x.userId)).toEqual([studentUser, guardianUser].sort((a, b) => a - b));
    expect(n[0]).toMatchObject({ params: { name: "রাফি", count: 1 }, link: "/portal/lesson-plans?week=2026-11-21", refKey: `lesson-week:${e.id}:2026-11-21` });
    expect((await runLessonPlanNotices("2026-11-22", now, [S])).schools.map((x) => x.told)).toEqual([0]); // the same week again: nothing new
  });
});

describe("after the class (T15.5)", () => {
  const line = (topic: string, note: string) => `বাকি (${topic}): ${note}`;
  const week = (sec: number, date: string, kind = "WEEKLY") => db.lessonPlan.findFirst({ where: { schoolId: S, sectionId: sec, subjectId: id.math, kind, date: new Date(date) } });

  it("only a writer, only once the plan is handed in and its week has begun", async () => {
    const p = (await week(id.secA, "2026-11-21"))!;
    const done = { taught: "DONE" as const, note: null, carry: false };
    expect(await markTaught(sdb(), S, teacher(), p.id, done, "2026-11-20", line)).toEqual({ ok: false, error: "notYet" });
    expect(await markTaught(sdb(), S, other_teacher(), p.id, done, "2026-12-01", line)).toEqual({ ok: false, error: "notFound" });
    expect(await markTaught(forSchool(other), other, teacher(), p.id, done, "2026-12-01", line)).toEqual({ ok: false, error: "notFound" });
    expect(await markTaught(sdb(), S, teacher(), p.id, done, "2026-12-01", line)).toEqual({ ok: true, carried: null });
    expect([(await week(id.secA, "2026-11-21"))?.taught, (await week(id.secA, "2026-11-21"))?.taughtNote]).toEqual(["DONE", null]);
  });

  it("partly, the rest carried: a new draft next week; again → added once; into a handed-in plan → not", async () => {
    const p = (await week(id.secA, "2026-11-21"))!;
    const partly = { taught: "PARTIAL" as const, note: "অনুশীলনী ৩.২", carry: true };
    expect(await markTaught(sdb(), S, teacher(), p.id, partly, "2026-12-01", line)).toEqual({ ok: true, carried: { date: "2026-11-28", how: "created" } });
    const next = (await week(id.secA, "2026-11-28"))!;
    expect([next.status, next.topic, next.method, next.authorId]).toEqual(["DRAFT", "ভগ্নাংশ", "বাকি (ভগ্নাংশ): অনুশীলনী ৩.২", id.teacherUser]);
    expect(await markTaught(sdb(), S, teacher(), p.id, partly, "2026-12-01", line)).toEqual({ ok: true, carried: { date: "2026-11-28", how: "added" } });
    expect((await week(id.secA, "2026-11-28"))?.method).toBe("বাকি (ভগ্নাংশ): অনুশীলনী ৩.২"); // not twice
    expect(await submitLessonPlan(sdb(), teacher(), next.id)).toEqual({ ok: true, status: "SUBMITTED" });
    expect(await markTaught(sdb(), S, teacher(), p.id, { ...partly, note: "৩.৩ও" }, "2026-12-01", line)).toEqual({ ok: true, carried: { date: "2026-11-28", how: "locked" } });
    expect((await week(id.secA, "2026-11-28"))?.method).toBe("বাকি (ভগ্নাংশ): অনুশীলনী ৩.২");
    expect((await week(id.secA, "2026-11-21"))?.taughtNote).toBe("৩.৩ও");
  });

  it("a daily plan: to the next day the routine has the subject", async () => {
    const p = (await week(id.secB, "2026-11-24", "DAILY"))!;
    const r = await markTaught(sdb(), S, admin(), p.id, { taught: "NOT_DONE", note: "ঝড়ে ছুটি", carry: true }, "2026-12-01", line);
    expect(r).toEqual({ ok: true, carried: { date: "2026-12-01", how: "created" } }); // Tuesday → the next Tuesday
    expect((await week(id.secB, "2026-12-01", "DAILY"))?.method).toBe(line(p.topic, "ঝড়ে ছুটি"));
  });
});

describe("the head teacher's report and the week's PDF (T15.6)", () => {
  it("per teacher: due, written, handed in, how it went; lowest hand-in first", async () => {
    const r = await lessonPlanReport(sdb(), admin(), "2026-11-21");
    expect(r.mode).toBe("WEEKLY");
    expect(r.teachers.map((t) => [t.staffId, t.due, t.written, t.handedIn, t.published, t.partial, t.unmarked])).toEqual([
      [id.otherTeacherStaff, 2, 0, 0, 0, 0, 0], // bangla in ক, math in খ: nothing this week
      [id.teacherStaff, 1, 1, 1, 1, 1, 0],
    ]);
    expect(r.sections.map((s) => s.sectionId).sort()).toEqual([id.secA, id.secB].sort());
  });

  it("who may print: an approver any section here; a teacher only where they teach", async () => {
    expect(await mayPrintSection(sdb(), { ...teacher(), canApprove: false }, id.secA)).toBe(true);
    expect(await mayPrintSection(sdb(), { ...teacher(), canApprove: false }, id.secB)).toBe(false);
    expect(await mayPrintSection(sdb(), { ...admin(), canApprove: true }, id.secB)).toBe(true);
    expect(await mayPrintSection(sdb(), { ...admin(), canApprove: true }, 999_999)).toBe(false);
    expect(await mayPrintSection(forSchool(other), { ...admin(), canApprove: true }, id.secA)).toBe(false);
  });

  it("the printed week: published plans only, whole, with the subject's teacher", async () => {
    const a = await sectionWeekForPrint(sdb(), id.secA, "2026-11-21");
    expect(a?.plans.map((p) => [p.kind, p.date, p.topic, p.method, p.teacher?.nameEn])).toEqual([["WEEKLY", "2026-11-21", "ভগ্নাংশ", "দলগত কাজ", "teacher"]]);
    const b = await sectionWeekForPrint(sdb(), id.secB, "2026-11-28");
    expect(b?.plans).toEqual([]); // returned, not published
    expect(await sectionWeekForPrint(forSchool(other), id.secA, "2026-11-21")).toBeNull();
  });
});

describe("homework (T15.7)", () => {
  let hw = 0;
  const input = (o: Partial<{ sectionId: number; subjectId: number; title: string; details: string | null; dueDate: string }> = {}) => ({ sectionId: id.secA, subjectId: id.math, title: "অনুশীলনী ৩.২", details: "১–৫ নম্বর", dueDate: "2026-12-03", ...o });

  it("given for one's own pair only; the section's families told once; a plan of the same pair kept as its source", async () => {
    expect(await createHomework(sdb(), S, teacher(), input({ sectionId: id.secB }))).toEqual({ ok: false, error: "notYours" });
    expect(await createHomework(forSchool(other), other, teacher(), input())).toEqual({ ok: false, error: "notYours" });
    const plan = (await db.lessonPlan.findFirstOrThrow({ where: { schoolId: S, sectionId: id.secA, subjectId: id.math, date: new Date("2026-11-21") } })).id;
    const elsewhere = (await db.lessonPlan.findFirstOrThrow({ where: { schoolId: S, sectionId: id.secB } })).id;
    const r = await createHomework(sdb(), S, teacher(), input(), plan);
    if (!r.ok) throw new Error(r.error);
    hw = r.id;
    const b = await createHomework(sdb(), S, teacher(), input({ title: "পুরনো", dueDate: "2026-11-10" }), elsewhere);
    if (!b.ok) throw new Error(b.error);
    expect((await db.homework.findMany({ where: { schoolId: S }, orderBy: { id: "asc" }, select: { lessonPlanId: true, sessionId: true, createdById: true } }))).toEqual([
      { lessonPlanId: plan, sessionId: id.session, createdById: id.teacherUser },
      { lessonPlanId: null, sessionId: id.session, createdById: id.teacherUser }, // another pair's plan is not its source
    ]);
    const told = await db.notification.findMany({ where: { schoolId: S, kind: "homework.assigned", refKey: `homework:${hw}` }, select: { params: true, link: true } });
    expect(told).toHaveLength(2); // the child and the guardian (from T15.4)
    expect(told[0]).toMatchObject({ params: { subject: "গণিত", title: "অনুশীলনী ৩.২" }, link: "/portal/homework" });
  });

  it("listed for its teacher (not for another's); changed by them only", async () => {
    expect((await homeworkList(sdb(), teacher())).map((h) => h.title)).toEqual(["অনুশীলনী ৩.২", "পুরনো"]);
    expect(await homeworkList(sdb(), other_teacher())).toEqual([]);
    expect((await homeworkList(sdb(), admin())).length).toBe(2);
    expect(await updateHomework(sdb(), other_teacher(), hw, { title: "x", details: null, dueDate: "2026-12-04" })).toEqual({ ok: false, error: "notFound" });
    expect(await updateHomework(sdb(), teacher(), hw, { title: "অনুশীলনী ৩.২ ও ৩.৩", details: null, dueDate: "2026-12-04" })).toEqual({ ok: true });
    expect((await db.homework.findUniqueOrThrow({ where: { id: hw } })).title).toBe("অনুশীলনী ৩.২ ও ৩.৩");
  });

  it("the file: a PDF or a picture only, private, replaced", async () => {
    expect(await setHomeworkFile(sdb(), S, teacher(), hw, Buffer.from("<html>"))).toEqual({ ok: false, error: "type" });
    expect(await setHomeworkFile(sdb(), S, other_teacher(), hw, Buffer.from("%PDF-1.4\n"))).toEqual({ ok: false, error: "notFound" });
    const a = await setHomeworkFile(sdb(), S, teacher(), hw, Buffer.from("%PDF-1.4\n% a\n"));
    if (!a.ok) throw new Error(a.error);
    expect(a.key).toMatch(new RegExp(`^schools/${S}/homework/${hw}-[a-f0-9]{12}\\.pdf$`));
    const b = await setHomeworkFile(sdb(), S, teacher(), hw, Buffer.from("%PDF-1.4\n% b\n"));
    if (!b.ok) throw new Error(b.error);
    expect(await getFileStore().get(a.key).catch(() => null)).toBeNull(); // the old one is gone
  });

  it("families: their section's, due from two weeks ago on, soonest first; taken back → gone, and the bell's note too", async () => {
    expect((await familyHomework(sdb(), id.secA, "2026-12-01")).map((h) => h.title)).toEqual(["অনুশীলনী ৩.২ ও ৩.৩"]); // the one due 10 Nov is too old
    expect(await familyHomework(sdb(), id.secB, "2026-12-01")).toEqual([]);
    expect(await cancelHomework(sdb(), other_teacher(), hw)).toEqual({ ok: false, error: "notFound" });
    expect(await cancelHomework(sdb(), teacher(), hw)).toEqual({ ok: true });
    expect(await familyHomework(sdb(), id.secA, "2026-12-01")).toEqual([]);
    expect(await db.notification.count({ where: { refKey: `homework:${hw}` } })).toBe(0);
    expect(await updateHomework(sdb(), teacher(), hw, { title: "x", details: null, dueDate: "2026-12-04" })).toEqual({ ok: false, error: "cancelled" });
  });
});

describe("who handed it in, and the demo (T15.8)", () => {
  it("the teacher's ticks: every studying student a row; the child's own shows in the portal", async () => {
    const r = await createHomework(sdb(), S, teacher(), { sectionId: id.secA, subjectId: id.math, title: "দশমিকের যোগ", details: null, dueDate: "2026-12-05" });
    if (!r.ok) throw new Error(r.error);
    const e = (await db.enrollment.findFirstOrThrow({ where: { schoolId: S, sectionId: id.secA } })).id;
    const h = await db.homework.findUniqueOrThrow({ where: { id: r.id }, select: { id: true, sectionId: true, sessionId: true } });
    expect((await homeworkRoster(sdb(), h)).map((x) => [x.enrollmentId, x.roll, x.done])).toEqual([[e, 1, null]]);
    const seen = async () => (await familyHomework(sdb(), id.secA, "2026-12-01", e)).find((x) => x.id === r.id)?.handedIn;
    expect(await seen()).toBeNull(); // not checked yet
    expect(await saveHomeworkChecks(sdb(), S, other_teacher(), r.id, [e])).toEqual({ ok: false, error: "notFound" });
    expect(await saveHomeworkChecks(sdb(), S, teacher(), r.id, [])).toEqual({ ok: true, done: 0, of: 1 });
    expect(await seen()).toBe(false);
    expect(await saveHomeworkChecks(sdb(), S, teacher(), r.id, [e, 999_999])).toEqual({ ok: true, done: 1, of: 1 }); // a stranger's id is ignored
    expect(await seen()).toBe(true);
    expect(await db.homeworkCheck.count({ where: { homeworkId: r.id } })).toBe(1);
    expect((await familyHomework(sdb(), id.secA, "2026-12-01")).find((x) => x.id === r.id)?.handedIn).toBeNull(); // no child given: nobody's tick
    await cancelHomework(sdb(), teacher(), r.id);
    expect(await saveHomeworkChecks(sdb(), S, teacher(), r.id, [e])).toEqual({ ok: false, error: "cancelled" });
  });

  it("the demo: last week published and taught, this week a mix, next week a few drafts; homework with ticks; once only", async () => {
    // pairs by class, section, subject code: ক বাংলা (no plans yet), ক গণিত (all its weeks already), খ গণিত (this week returned)
    expect(await fillLessonPlansDemo(S, "2026-12-01")).toEqual({ mode: "WEEKLY", plans: 4, homework: 4, checks: 1 });
    const bangla = await db.lessonPlan.findMany({ where: { schoolId: S, sectionId: id.secA, subjectId: id.bangla }, orderBy: { date: "asc" }, select: { date: true, status: true, taught: true } });
    expect(bangla.map((p) => [p.date.toISOString().slice(0, 10), p.status, p.taught])).toEqual([["2026-11-21", "PUBLISHED", "DONE"], ["2026-11-28", "DRAFT", null], ["2026-12-05", "DRAFT", null]]);
    expect(await fillLessonPlansDemo(S, "2026-12-01")).toEqual({ mode: "WEEKLY", plans: 0, homework: 0, checks: 0 });
  });
});
