// npm run test:db — class plans (T15.1): a teacher plans only their own subjects in their
// sections this year, an admin any taught one; a weekly plan is kept under its Saturday, one per
// section-subject-week; handed in → waits for approval (or is published at once when the school
// needs none); approved → published and fixed; returned → editable again; another school's not found.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { parseLessonPlanForm } from "@/server/services/lesson-plan";
import { lessonPlanSettings, reviewLessonPlan, saveLessonPlan, submitLessonPlan, writableSlots } from "./lesson-plans";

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
  await db.lessonPlan.deleteMany({ where });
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
