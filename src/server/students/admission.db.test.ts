// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { addClassSubject, ClassSubjectInput, saveElectiveRule } from "@/server/academic/class-subjects";
import { createSubject, NewSubjectInput } from "@/server/academic/subjects";
import { AdmissionInput, admissionOptions, admitStudent, findGuardianByPhone, studentLimit } from "./admission";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);

const raw = (over: { student?: object; guardians?: object[]; enrollment?: object } = {}) => ({
  student: {
    nameBn: "রহিম উদ্দিন", nameEn: "Rahim Uddin", dateOfBirth: "2014-03-15", gender: "MALE", religion: "ISLAM", bloodGroup: "",
    birthRegNo: "", presentAddress: "", permanentAddress: "", sameAddress: false, previousSchool: "", admissionDate: "2026-01-05",
    ...over.student,
  },
  guardians: over.guardians ?? [{ relation: "FATHER", name: "করিম উদ্দিন", phone: "01711111111", nid: "", occupation: "কৃষক", isPrimary: true }],
  enrollment: { sessionId: String(id.session), sectionId: String(id.sixA), roll: "1", groupId: "", electiveSubjectIds: [], optionalSubjectId: "", ...over.enrollment },
});
const admit = (over: Parameters<typeof raw>[0] = {}, opts: { acceptWarnings?: boolean } = {}) => admitStudent(sdb(), S, AdmissionInput.parse(raw(over)), actor, opts);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Adm ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 8, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `adm-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "ভর্তি স্কুল", nameEn: "Admission School", eiin: "", board: "", levels: ["SECONDARY", "HIGHER_SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`adm-${run}`);
  other = await make(`adm2-${run}`);
  const cls = (order: number, schoolId = S) => db.schoolClass.findFirstOrThrow({ where: { schoolId, order } }).then((c) => c.id);
  id.session = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } })).id;
  id.six = await cls(9);
  id.nine = await cls(12);
  id.eleven = await cls(14);
  id.science = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Science" } })).id;
  id.humanities = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Humanities" } })).id;
  const sec = (classId: number, name: string, extra = {}) => db.section.create({ data: { schoolId: S, classId, name, ...extra } }).then((s) => s.id);
  id.sixA = await sec(id.six, "A", { capacity: 3 });
  id.sixB = await sec(id.six, "B");
  id.nineSci = await sec(id.nine, "Science", { groupId: id.science });
  id.nineMixed = await sec(id.nine, "Mixed");
  id.elevenA = await sec(id.eleven, "A");
  id.otherSection = (await db.section.create({ data: { schoolId: other, classId: await cls(9, other), name: "A" } })).id;
  // Science electives in Class Nine: Biology and Higher Math (4th-subject candidates).
  const subject = async (code: string, nameEn: string) => {
    await createSubject(sdb(), S, NewSubjectInput.parse({ kind: "SINGLE", nameBn: nameEn, nameEn, code, religion: "" }), actor);
    return (await db.subject.findFirstOrThrow({ where: { schoolId: S, code } })).id;
  };
  id.biology = await subject("138", "Biology");
  id.higherMath = await subject("126", "Higher Math");
  id.agri = await subject("134", "Agriculture");
  const homeScience = await subject("151", "Home Science");
  await addClassSubject(sdb(), S, ClassSubjectInput.parse({ classId: String(id.nine), subjectId: String(homeScience), groupId: String(id.science), type: "OPTIONAL", fourthOnly: "on", writtenFull: "100", writtenPass: "", mcqFull: "", mcqPass: "", practicalFull: "", practicalPass: "", sortOrder: "" }), actor);
  for (const [subjectId, groupId] of [[id.biology, id.science], [id.higherMath, id.science], [id.agri, id.humanities]]) {
    await addClassSubject(sdb(), S, ClassSubjectInput.parse({ classId: String(id.nine), subjectId: String(subjectId), groupId: String(groupId), type: "OPTIONAL", writtenFull: "100", writtenPass: "", mcqFull: "", mcqPass: "", practicalFull: "", practicalPass: "", sortOrder: "" }), actor);
  }
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.enrollmentSubject.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.guardian.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.electiveRule.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.subject.deleteMany({ where });
    await db.section.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.staff.deleteMany({ where });
    await db.user.deleteMany({ where });
    await db.academicSession.deleteMany({ where });
    await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
    await db.gradeScale.deleteMany({ where });
    await db.smsTemplate.deleteMany({ where });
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

describe("admitStudent", () => {
  it("admits with a Student ID, guardian and enrollment, all at once", async () => {
    const r = await admit({ student: { birthRegNo: "20142611523456789" } });
    expect(r).toMatchObject({ ok: true, studentCode: "2026-0001" });
    if (!r.ok) return;
    const s = await db.student.findUniqueOrThrow({
      where: { id: r.studentId },
      include: { guardians: { include: { guardian: true } }, enrollments: true },
    });
    expect([s.nameBn, s.birthRegNo, s.dateOfBirth.toISOString().slice(0, 10)]).toEqual(["রহিম উদ্দিন", "20142611523456789", "2014-03-15"]);
    expect(s.guardians.map((g) => [g.relation, g.isPrimary, g.guardian.phone, g.guardian.occupation])).toEqual([["FATHER", true, "01711111111", "কৃষক"]]);
    expect(s.enrollments.map((e) => [e.sectionId, e.roll, e.classId])).toEqual([[id.sixA, 1, id.six]]);
    expect(await db.auditLog.count({ where: { schoolId: S, action: "ADMIT" } })).toBe(1);
  });

  it("a brother with the same father's phone is linked to the same guardian", async () => {
    const r = await admit({
      student: { nameBn: "করিম", nameEn: "Karim", dateOfBirth: "2014-08-01" },
      guardians: [
        { relation: "FATHER", name: "অন্য নাম", phone: "+8801711111111", nid: "1234567890", occupation: "", isPrimary: false },
        { relation: "MOTHER", name: "রহিমা", phone: "01811111111", nid: "", occupation: "", isPrimary: true },
      ],
      enrollment: { roll: "2" },
    });
    expect(r).toMatchObject({ ok: true, studentCode: "2026-0002" });
    expect(await db.guardian.count({ where: { schoolId: S, phone: "01711111111" } })).toBe(1);
    const father = await db.guardian.findFirstOrThrow({ where: { schoolId: S, phone: "01711111111" } });
    expect([father.name, father.nid]).toEqual(["করিম উদ্দিন", "1234567890"]); // name kept, missing NID filled in
    const found = await findGuardianByPhone(sdb(), "01711111111");
    expect(found?.children.map((c) => c.studentCode)).toEqual(["2026-0001", "2026-0002"]);
    expect(await findGuardianByPhone(forSchool(other), "01711111111")).toBeNull(); // other school: not found
  });

  it("refuses a taken roll, a full section and a used birth registration — saving nothing", async () => {
    expect(await admit({ enrollment: { roll: "1" } })).toEqual({ ok: false, errors: { "enrollment.roll": "rollTaken" } });
    expect(await admit({ student: { birthRegNo: "20142611523456789" }, enrollment: { roll: "9" } })).toEqual({ ok: false, errors: { "student.birthRegNo": "birthRegTaken:2026-0001" } });
    expect((await admit({ student: { nameEn: "Third" }, enrollment: { roll: "3" } })).ok).toBe(true); // 3rd seat of 3
    expect(await admit({ enrollment: { roll: "4" } })).toEqual({ ok: false, errors: { "enrollment.sectionId": "sectionFull:3" } });
    expect(await db.student.count({ where: { schoolId: S } })).toBe(3);
  });

  it("checks session type, groups and ids from other schools", async () => {
    expect(await admit({ enrollment: { sectionId: String(id.elevenA) } })).toEqual({ ok: false, errors: { "enrollment.sessionId": "sessionType" } });
    expect(await admit({ enrollment: { sectionId: String(id.otherSection) } })).toEqual({ ok: false, errors: { "enrollment.sectionId": "section" } });
    expect(await admit({ enrollment: { sectionId: String(id.sixB), groupId: String(id.science) } })).toEqual({ ok: false, errors: { "enrollment.groupId": "group" } });
    expect(await admit({ enrollment: { sectionId: String(id.nineMixed) } })).toEqual({ ok: false, errors: { "enrollment.groupId": "groupRequired" } });
    expect(await admit({ enrollment: { sectionId: String(id.nineSci), groupId: String(id.humanities) } })).toEqual({ ok: false, errors: { "enrollment.groupId": "groupNotSection" } });
  });

  it("Class Nine science: Biology + Higher Math, Higher Math as 4th subject", async () => {
    const r = await admit({
      student: { nameEn: "Science Student", dateOfBirth: "2011-02-02" },
      enrollment: { sectionId: String(id.nineSci), roll: "1", electiveSubjectIds: [String(id.biology), String(id.higherMath)], optionalSubjectId: String(id.higherMath) },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const e = await db.enrollment.findFirstOrThrow({ where: { studentId: r.studentId }, include: { electives: true } });
    expect([e.groupId, e.optionalSubjectId, e.electives.map((x) => x.subjectId).sort()]).toEqual([id.science, id.higherMath, [id.biology, id.higherMath].sort()]);
    // Agriculture is a Humanities elective, not offered to Science.
    expect(await admit({ student: { nameEn: "Agri Student", dateOfBirth: "2011-02-02" }, enrollment: { sectionId: String(id.nineSci), roll: "2", electiveSubjectIds: [String(id.agri)] } })).toEqual({
      ok: false,
      errors: { "enrollment.electiveSubjectIds": "electiveNotOffered" },
    });
  });

  it("Class Nine science with a rule: take 2, one the 4th; Home Science only as the 4th", async () => {
    const homeSci = (await db.subject.findFirstOrThrow({ where: { schoolId: S, code: "151" } })).id;
    await saveElectiveRule(sdb(), S, { classId: id.nine, groupId: id.science, pick: 2, fourthRequired: true }, actor);
    const nine = (electives: number[], fourth: number | null) =>
      admit({
        student: { nameEn: "Rule Student", dateOfBirth: "2011-02-02" },
        enrollment: { sectionId: String(id.nineSci), roll: "5", electiveSubjectIds: electives.map(String), optionalSubjectId: fourth ? String(fourth) : "" },
      });
    expect(await nine([id.biology], id.biology)).toEqual({ ok: false, errors: { "enrollment.electiveSubjectIds": "electiveCount:2" } });
    expect(await nine([id.biology, id.higherMath], null)).toEqual({ ok: false, errors: { "enrollment.optionalSubjectId": "fourthRequired" } });
    expect(await nine([id.biology, homeSci], id.biology)).toEqual({ ok: false, errors: { "enrollment.optionalSubjectId": "fourthOnly" } });
    // the options carry the rule and the flag, for the form's hint
    const o = await admissionOptions(sdb());
    expect(o.electiveRules.filter((r) => r.classId === id.nine)).toEqual([{ classId: id.nine, groupId: id.science, pick: 2, fourthRequired: true }]);
    expect(o.electives.find((e) => e.id === homeSci)?.fourthOnly).toBe(true);
    await saveElectiveRule(sdb(), S, { classId: id.nine, groupId: id.science, pick: null, fourthRequired: true }, actor);
  });

  it("warnings first; saved once accepted", async () => {
    const odd = { student: { nameEn: "Young", dateOfBirth: "2023-01-01" }, enrollment: { sectionId: String(id.sixB), roll: "1" } }; // 3 years old in Class Six
    expect(await admit(odd)).toEqual({ ok: false, errors: {}, warnings: ["ageForClass"] });
    expect((await admit(odd, { acceptWarnings: true })).ok).toBe(true);
  });

  it("stops at the plan's student limit", async () => {
    const limit = await studentLimit(sdb());
    expect(limit.max).toBe(8);
    for (let roll = 2; limit.active + roll - 2 < 8; roll++) {
      expect((await admit({ student: { nameEn: `Fill ${"ABCDEFGHIJKLMNOP"[roll]}` }, enrollment: { sectionId: String(id.sixB), roll: String(roll) } })).ok).toBe(true);
    }
    expect(await admit({ enrollment: { sectionId: String(id.sixB), roll: "50" } })).toEqual({ ok: false, errors: { form: "planLimit:8" } });
  });

  it("offers the form only this school's choices", async () => {
    const o = await admissionOptions(sdb());
    expect(o.sections.map((s) => s.id)).not.toContain(id.otherSection);
    expect(o.electives.filter((e) => e.classId === id.nine).map((e) => [e.code, e.groupId === id.science ? "Sci" : "Hum"])).toEqual([["151", "Sci"], ["138", "Sci"], ["126", "Sci"], ["134", "Hum"]]);
    expect(o.maxRolls[`${id.session}:${id.sixA}`]).toBe(3);
  });
});
