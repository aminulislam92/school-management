// npm run test:db — subjects into classes from one CSV file: names matched to this school's
// classes, groups and subjects; the class rules of the form; already there skipped; all or nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { parseClassSubjectCsv } from "./class-subject-import-schema";
import { addClassSubject, ClassSubjectInput, importClassSubjects, listClassSubjects, planClassSubjectImport } from "./class-subjects";
import { createSubject, NewSubjectInput } from "./subjects";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
let six: { id: number; nameBn: string; nameEn: string };
let nine: { id: number; nameBn: string; nameEn: string };
const sdb = () => forSchool(S);
const lines = (text: string) => {
  const r = parseClassSubjectCsv(text);
  if (!r.ok) throw new Error(r.error);
  return r.lines;
};
const HEAD = "class,subject_code,group,type,written_full,written_pass,mcq_full,mcq_pass,practical_full,practical_pass\n";

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `CSI ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `csi-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({ code: `csi-${run}`, nameBn: "কলেজ স্কুল", nameEn: "College School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `csi-${run}@school.test`, adminPhone: "" }),
    actor, new Date(),
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  six = await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 }, select: { id: true, nameBn: true, nameEn: true } });
  nine = await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 12 }, select: { id: true, nameBn: true, nameEn: true } });
  const add = (o: Record<string, string>) => createSubject(sdb(), S, NewSubjectInput.parse(o), actor);
  await add({ kind: "TWO_PAPER", nameBn: "বাংলা", nameEn: "Bangla", code1: "101", code2: "102" });
  await add({ kind: "SINGLE", nameBn: "গণিত", nameEn: "Mathematics", code: "109", religion: "" });
  await add({ kind: "SINGLE", nameBn: "ইসলাম", nameEn: "Islam", code: "111", religion: "ISLAM" });
  await add({ kind: "SINGLE", nameBn: "পদার্থ", nameEn: "Physics", code: "136", religion: "" });
  await add({ kind: "SINGLE", nameBn: "উচ্চতর গণিত", nameEn: "Higher Math", code: "126", religion: "" });
  // Mathematics is already in Six
  const math = await db.subject.findFirstOrThrow({ where: { schoolId: S, code: "109" } });
  await addClassSubject(sdb(), S, ClassSubjectInput.parse({ classId: String(six.id), subjectId: String(math.id), groupId: "", type: "COMPULSORY", writtenFull: "100", writtenPass: "", mcqFull: "", mcqPass: "", practicalFull: "", practicalPass: "", sortOrder: "" }), actor);
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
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
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("class subjects from CSV", () => {
  const file = () =>
    HEAD +
    [
      `${six.nameBn},102,,,70,,30,,,`, // a paper's code: Bangla with both papers
      `${six.nameEn},109,,,100,,,,,`, // already there
      `${six.nameBn},111,,,70,,30,,,`, // religion by itself
      `${nine.nameBn},136,বিজ্ঞান,,50,,25,,25,`,
      `${nine.nameBn},126,Science,চতুর্থ,50,,25,,25,`,
      `${six.nameBn},126,,চতুর্থ,100,,,,,`, // 4th subject below Nine
      `${six.nameBn},136,বিজ্ঞান,,100,,,,,`, // groups in a class without them
      `অষ্টাদশ,109,,,100,,,,,`, // no such class
      `${nine.nameBn},999,,,100,,,,,`, // no such subject
      `${nine.nameBn},136,,,100,,,,,`, // clashes with line 5 (all students vs Science)
    ].join("\n");

  it("the preview: each line in this school's terms", async () => {
    const plan = await planClassSubjectImport(sdb(), lines(file()));
    expect(plan.map((l) => [l.line, l.status, l.errors])).toEqual([
      [2, "new", []], [3, "exists", []], [4, "new", []], [5, "new", []], [6, "new", []],
      [7, "error", ["optionalNineUp"]], [8, "error", ["noGroupsInClass"]], [9, "error", ["classUnknown"]], [10, "error", ["subjectUnknown"]], [11, "error", ["dupInFile:5"]],
    ]);
    expect(plan[0].subjectLabel?.code).toBe("101+102");
    expect(plan[2].type).toBe("RELIGION");
    expect(await db.classSubject.count({ where: { class: { schoolId: S } } })).toBe(1);
  });

  it("adds the new ones in order, papers included; again → nothing more", async () => {
    const r = await importClassSubjects(sdb(), S, lines(file()), actor);
    expect(r.added).toBe(4);
    const inSix = await listClassSubjects(sdb(), six.id);
    expect(inSix.map((x) => [x.subject.code, x.type, x.writtenFull, x.writtenPass, x.mcqFull, x.mcqPass])).toEqual([
      ["109", "COMPULSORY", 100, 33, 0, 0], ["101", "COMPULSORY", 70, 23, 30, 10], ["102", "COMPULSORY", 70, 23, 30, 10], ["111", "RELIGION", 70, 23, 30, 10],
    ]);
    const inNine = await listClassSubjects(sdb(), nine.id);
    expect(inNine.map((x) => [x.subject.code, x.type, x.group?.nameEn, x.practicalFull])).toEqual([["136", "COMPULSORY", "Science", 25], ["126", "OPTIONAL", "Science", 25]]);
    expect((await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "IMPORT", entity: "ClassSubject" } })).after).toMatchObject({ added: 4 });
    expect((await importClassSubjects(sdb(), S, lines(file()), actor)).added).toBe(0);
  });
});
