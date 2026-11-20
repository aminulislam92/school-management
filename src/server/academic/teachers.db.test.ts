// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { createSubject, NewSubjectInput } from "./subjects";
import { addClassSubject, ClassSubjectInput } from "./class-subjects";
import { copyTeachers, saveSectionTeachers, sessionsForClass, teacherBoard, teachingOf } from "./teachers";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);

/** The board as "section: CT=name | code=name ..." lines, easy to compare. */
const show = async (classId: number, sessionId: number) => {
  const cls = await db.schoolClass.findUniqueOrThrow({ where: { id: classId }, select: { id: true, hasGroups: true } });
  const b = await teacherBoard(sdb(), cls, sessionId);
  const who = (staffId: number | null) => b.staff.find((s) => s.id === staffId)?.nameEn ?? "-";
  return b.sections.map((s) => `${s.name}: CT=${who(s.classTeacherId)} | ${s.subjects.map((x) => `${x.code}=${who(x.staffId)}`).join(" ")}`);
};
const save = (sessionId: number, sectionId: number, classTeacherId: number | null, subjectTeachers: Record<number, number | null> = {}) =>
  saveSectionTeachers(sdb(), S, { sessionId, sectionId, classTeacherId, subjectTeachers }, actor);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `TA ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 10, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `ta-${run}@x.test` } })).id;
  const make = async (code: string, levels: string[]) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "শিক্ষক স্কুল", nameEn: "TA School", eiin: "", board: "", levels, phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`ta-${run}`, ["SECONDARY", "HIGHER_SECONDARY"]);
  other = await make(`ta2-${run}`, ["SECONDARY"]);
  await db.academicSession.deleteMany({ where: { schoolId: { in: [S, other] } } }); // start clean, make our own
  const session = (schoolId: number, name: string, type: "SCHOOL" | "COLLEGE", y: number, isCurrent: boolean) =>
    db.academicSession.create({ data: { schoolId, name, type, isCurrent, startDate: new Date(`${y}-01-01`), endDate: new Date(`${y}-12-31`) } }).then((s) => s.id);
  id.s2025 = await session(S, "2025", "SCHOOL", 2025, false);
  id.s2026 = await session(S, "2026", "SCHOOL", 2026, true);
  id.college = await session(S, "2026-27", "COLLEGE", 2026, true);
  id.other2026 = await session(other, "2026", "SCHOOL", 2026, true);

  const cls = async (schoolId: number, order: number) => (await db.schoolClass.findFirstOrThrow({ where: { schoolId, order } })).id;
  id.six = await cls(S, 9);
  id.nine = await cls(S, 12);
  id.eleven = await cls(S, 14);
  await db.schoolClass.update({ where: { id: id.nine }, data: { hasGroups: true } });
  id.science = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Science" } })).id;
  id.humanities = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Humanities" } })).id;

  const section = (classId: number, name: string, groupId: number | null = null) => db.section.create({ data: { schoolId: S, classId, name, groupId } }).then((s) => s.id);
  id.sixA = await section(id.six, "A");
  id.sixB = await section(id.six, "B");
  id.nineSci = await section(id.nine, "Sci", id.science);
  id.nineHum = await section(id.nine, "Hum", id.humanities);
  id.otherSection = await db.section.create({ data: { schoolId: other, classId: await cls(other, 9), name: "A" } }).then((s) => s.id);

  const subj = async (input: Record<string, string>) => {
    await createSubject(sdb(), S, NewSubjectInput.parse(input), actor);
    return (await db.subject.findFirstOrThrow({ where: { schoolId: S, code: input.code ?? `${input.code1}+${input.code2}` } })).id;
  };
  id.math = await subj({ kind: "SINGLE", nameBn: "গণিত", nameEn: "Math", code: "109", religion: "" });
  id.bangla = await subj({ kind: "TWO_PAPER", nameBn: "বাংলা", nameEn: "Bangla", code1: "101", code2: "102" });
  id.b1 = (await db.subject.findFirstOrThrow({ where: { schoolId: S, code: "101" } })).id;
  id.b2 = (await db.subject.findFirstOrThrow({ where: { schoolId: S, code: "102" } })).id;
  id.physics = await subj({ kind: "SINGLE", nameBn: "পদার্থ", nameEn: "Physics", code: "136", religion: "" });
  id.civics = await subj({ kind: "SINGLE", nameBn: "পৌরনীতি", nameEn: "Civics", code: "140", religion: "" });
  const add = (classId: number, subjectId: number, groupId = "") =>
    addClassSubject(sdb(), S, ClassSubjectInput.parse({ classId: String(classId), subjectId: String(subjectId), groupId, type: "COMPULSORY", writtenFull: "100", writtenPass: "", mcqFull: "", mcqPass: "", practicalFull: "", practicalPass: "", sortOrder: "" }), actor);
  await add(id.six, id.math);
  await add(id.six, id.bangla);
  await add(id.nine, id.math);
  await add(id.nine, id.physics, String(id.science));
  await add(id.nine, id.civics, String(id.humanities));

  // Staff: two teachers with logins and roles, one without login, one inactive; one in the other school.
  const staff = async (schoolId: number, nameEn: string, phone: string, roles: ("TEACHER" | "CLASS_TEACHER")[] | null, isActive = true) => {
    const user = roles ? await db.user.create({ data: { schoolId, phone, roles: { create: roles.map((role) => ({ role })) } } }) : null;
    return (await db.staff.create({ data: { schoolId, nameEn, designation: "Teacher", phone, isActive, userId: user?.id } })).id;
  };
  id.rahima = await staff(S, "Rahima", "01711000001", ["TEACHER", "CLASS_TEACHER"]);
  id.karim = await staff(S, "Karim", "01711000002", ["TEACHER"]);
  id.nologin = await staff(S, "Nologin", "01711000003", null);
  id.gone = await staff(S, "Gone", "01711000004", ["TEACHER"], false);
  id.stranger = await staff(other, "Stranger", "01711000005", ["TEACHER"]);
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.classTeacherAssignment.deleteMany({ where: { section: where } });
    await db.teacherSubjectAssignment.deleteMany({ where: { section: where } });
    await db.section.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.subject.deleteMany({ where: { ...where, paperOfId: { not: null } } });
    await db.subject.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.user.deleteMany({ where });
    await db.academicSession.deleteMany({ where });
    await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
    await db.gradeScale.deleteMany({ where });
    await db.smsTemplate.deleteMany({ where });
    await db.leaveType.deleteMany({ where });
    await db.feeType.deleteMany({ where });
    await db.group.deleteMany({ where });
    await db.schoolClass.deleteMany({ where });
    await db.schoolSetting.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("teacher assignments", () => {
  it("picks the session by class: school classes → SCHOOL, Class 11 → COLLEGE", async () => {
    const six = await sessionsForClass(sdb(), "SECONDARY");
    expect([six.session?.name, six.previous?.name, six.sessions.map((s) => s.name)]).toEqual(["2026", "2025", ["2026", "2025"]]);
    expect((await sessionsForClass(sdb(), "SECONDARY", id.s2025)).previous).toBeNull();
    expect((await sessionsForClass(sdb(), "HIGHER_SECONDARY")).session?.name).toBe("2026-27");
    expect((await sessionsForClass(sdb(), "HIGHER_SECONDARY", id.s2026)).session?.name).toBe("2026-27"); // a school session is not offered
  });

  it("each section lists its own subjects: papers one by one, group subjects only in that group", async () => {
    expect(await show(id.six, id.s2026)).toEqual(["A: CT=- | 109=- 101=- 102=-", "B: CT=- | 109=- 101=- 102=-"]);
    expect(await show(id.nine, id.s2026)).toEqual(["Hum: CT=- | 109=- 140=-", "Sci: CT=- | 109=- 136=-"]);
  });

  it("saves the class teacher and subject teachers, and logs readable names", async () => {
    expect(await save(id.s2026, id.sixA, id.rahima, { [id.math]: id.karim, [id.b1]: id.rahima, [id.b2]: id.karim })).toEqual({ ok: true, changed: true });
    expect(await show(id.six, id.s2026)).toEqual(["A: CT=Rahima | 109=Karim 101=Rahima 102=Karim", "B: CT=- | 109=- 101=- 102=-"]);
    // Same again: nothing written.
    expect(await save(id.s2026, id.sixA, id.rahima, { [id.math]: id.karim, [id.b1]: id.rahima, [id.b2]: id.karim })).toEqual({ ok: true, changed: false });
    // Change one, clear one; the class teacher moves to Karim.
    expect(await save(id.s2026, id.sixA, id.karim, { [id.math]: id.rahima, [id.b2]: null })).toEqual({ ok: true, changed: true });
    expect(await show(id.six, id.s2026)).toEqual(["A: CT=Karim | 109=Rahima 101=Rahima 102=-", "B: CT=- | 109=- 101=- 102=-"]);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "Section", entityId: String(id.sixA) }, orderBy: { id: "desc" } });
    expect([log.action, log.before, log.after]).toEqual([
      "ASSIGN",
      { "2026 · classTeacher": "Rahima", "2026 · 109": "Karim", "2026 · 102": "Karim" },
      { "2026 · classTeacher": "Karim", "2026 · 109": "Rahima", "2026 · 102": null },
    ]);
    // Another session is separate.
    expect(await show(id.six, id.s2025)).toEqual(["A: CT=- | 109=- 101=- 102=-", "B: CT=- | 109=- 101=- 102=-"]);
  });

  it("refuses wrong ids: other school, wrong session type, subject not studied, inactive staff", async () => {
    expect(await save(id.s2026, id.otherSection, null)).toEqual({ ok: false, error: "section" });
    expect(await save(id.other2026, id.sixB, null)).toEqual({ ok: false, error: "session" });
    expect(await save(id.college, id.sixB, null)).toEqual({ ok: false, error: "session" });
    expect(await save(id.s2026, id.nineSci, null, { [id.civics]: id.karim })).toEqual({ ok: false, error: "subject" }); // humanities only
    expect(await save(id.s2026, id.sixB, null, { [id.bangla]: id.karim })).toEqual({ ok: false, error: "subject" }); // the parent, not a paper
    expect(await save(id.s2026, id.sixB, id.stranger)).toEqual({ ok: false, error: "staff" });
    expect(await save(id.s2026, id.sixB, id.gone)).toEqual({ ok: false, error: "staff" });
    expect(await save(id.s2026, id.sixB, null, { [id.math]: 999999 })).toEqual({ ok: false, error: "staff" });
    expect(await show(id.six, id.s2026)).toEqual(["A: CT=Karim | 109=Rahima 101=Rahima 102=-", "B: CT=- | 109=- 101=- 102=-"]);
  });

  it("someone switched off later keeps their slot while the rest of the section is saved", async () => {
    await db.staff.update({ where: { id: id.gone }, data: { isActive: true } });
    expect(await save(id.s2026, id.sixB, id.gone, { [id.math]: id.gone })).toEqual({ ok: true, changed: true });
    await db.staff.update({ where: { id: id.gone }, data: { isActive: false } });
    expect(await save(id.s2026, id.sixB, id.gone, { [id.math]: id.gone, [id.b1]: id.karim })).toEqual({ ok: true, changed: true });
    expect(await save(id.s2026, id.sixB, id.gone, { [id.b2]: id.gone })).toEqual({ ok: false, error: "staff" }); // but not into a new slot
    expect(await show(id.six, id.s2026)).toEqual(["A: CT=Karim | 109=Rahima 101=Rahima 102=-", "B: CT=Gone | 109=Gone 101=Karim 102=-"]);
  });

  it("the board flags no login / no role, and the staff profile lists what they teach", async () => {
    expect(await save(id.s2026, id.nineSci, id.nologin, { [id.physics]: id.karim })).toEqual({ ok: true, changed: true });
    const b = await teacherBoard(sdb(), { id: id.nine, hasGroups: true }, id.s2026);
    const flags = (sid: number) => {
      const s = b.staff.find((x) => x.id === sid)!;
      return [s.hasLogin, s.teaches, s.classTeacherRole];
    };
    expect([flags(id.rahima), flags(id.karim), flags(id.nologin)]).toEqual([[true, true, true], [true, true, false], [false, false, false]]);
    expect(b.classTeachers.map((c) => c.sectionId).sort()).toEqual([id.sixA, id.sixB, id.nineSci].sort());

    const k = await teachingOf(sdb(), id.karim);
    expect(k.classTeacher.map((a) => `${a.section.class.nameEn} ${a.section.name}`)).toEqual(["Class Six A"]);
    expect(k.subjects.map((a) => `${a.section.class.nameEn} ${a.section.name} ${a.subject.code}`)).toEqual(["Class Six B 101", "Class Nine Sci 136"]);
    expect(await teachingOf(forSchool(other), id.karim)).toEqual({ classTeacher: [], subjects: [] });
  });

  it("copies last session into empty slots only, skipping switched-off staff", async () => {
    // 2025: Rahima taught Six A math and was class teacher of Six B; Gone (inactive) taught 101.
    await save(id.s2025, id.sixA, null, { [id.math]: id.rahima });
    await db.classTeacherAssignment.create({ data: { sessionId: id.s2025, sectionId: id.sixB, staffId: id.rahima } });
    await db.teacherSubjectAssignment.create({ data: { sessionId: id.s2025, sectionId: id.sixA, subjectId: id.b2, staffId: id.gone } });
    // Into a fresh session.
    const s2027 = await db.academicSession.create({ data: { schoolId: S, name: "2027", type: "SCHOOL", startDate: new Date("2027-01-01"), endDate: new Date("2027-12-31") } });
    expect(await copyTeachers(sdb(), S, { classId: id.six, fromSessionId: id.s2026, toSessionId: s2027.id }, actor)).toEqual({ ok: true, count: 4 });
    expect(await show(id.six, s2027.id)).toEqual(["A: CT=Karim | 109=Rahima 101=Rahima 102=-", "B: CT=- | 109=- 101=Karim 102=-"]);
    // Again: nothing new.
    expect(await copyTeachers(sdb(), S, { classId: id.six, fromSessionId: id.s2026, toSessionId: s2027.id }, actor)).toEqual({ ok: true, count: 0 });
    // From 2025 into 2027: fills only Six B's empty class teacher; Gone is skipped.
    expect(await copyTeachers(sdb(), S, { classId: id.six, fromSessionId: id.s2025, toSessionId: s2027.id }, actor)).toEqual({ ok: true, count: 1 });
    expect(await show(id.six, s2027.id)).toEqual(["A: CT=Karim | 109=Rahima 101=Rahima 102=-", "B: CT=Rahima | 109=- 101=Karim 102=-"]);
    // Wrong type or another school's session.
    expect(await copyTeachers(sdb(), S, { classId: id.six, fromSessionId: id.college, toSessionId: s2027.id }, actor)).toEqual({ ok: false, error: "session" });
    expect(await copyTeachers(sdb(), S, { classId: id.six, fromSessionId: id.other2026, toSessionId: s2027.id }, actor)).toEqual({ ok: false, error: "session" });
    expect(await copyTeachers(forSchool(other), other, { classId: id.six, fromSessionId: id.s2026, toSessionId: s2027.id }, actor)).toEqual({ ok: false, error: "class" });
  });
});
