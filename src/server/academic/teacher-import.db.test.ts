// npm run test:db — teachers from a CSV: what each line means here, and saving it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { addClassSubject, ClassSubjectInput } from "./class-subjects";
import { createSubject, NewSubjectInput } from "./subjects";
import { parseTeacherCsv } from "./teacher-import-schema";
import { importTeachers, planTeacherImport } from "./teachers";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const lines = (csv: string) => {
  const p = parseTeacherCsv(csv);
  if (!p.ok) throw new Error(p.error);
  return p.lines;
};
const plan = async (csv: string) => (await planTeacherImport(sdb(), lines(csv))).map((l) => [l.status, ...l.errors, ...l.warnings].join(" "));

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `TI ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 10, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `ti-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "শিক্ষক স্কুল", nameEn: "TI School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`ti-${run}`);
  other = await make(`ti2-${run}`);
  await db.academicSession.deleteMany({ where: { schoolId: { in: [S, other] } } });
  id.s2026 = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.s2027 = (await db.academicSession.create({ data: { schoolId: S, name: "2027", type: "SCHOOL", isCurrent: false, startDate: new Date("2027-01-01"), endDate: new Date("2027-12-31") } })).id;
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  const section = (name: string, shift: "MORNING" | "DAY" = "MORNING") => db.section.create({ data: { schoolId: S, classId: id.six, name, shift } }).then((s) => s.id);
  id.kaMorning = await section("ক");
  id.kaDay = await section("ক", "DAY");
  id.kha = await section("খ");

  const subj = async (input: Record<string, string>) => {
    await createSubject(sdb(), S, NewSubjectInput.parse(input), actor);
    return (await db.subject.findFirstOrThrow({ where: { schoolId: S, code: input.code ?? `${input.code1}+${input.code2}` } })).id;
  };
  id.math = await subj({ kind: "SINGLE", nameBn: "গণিত", nameEn: "Math", code: "109", religion: "" });
  id.bangla = await subj({ kind: "TWO_PAPER", nameBn: "বাংলা", nameEn: "Bangla", code1: "101", code2: "102" });
  id.physics = await subj({ kind: "SINGLE", nameBn: "পদার্থ", nameEn: "Physics", code: "136", religion: "" });
  for (const subjectId of [id.math, id.bangla]) {
    await addClassSubject(sdb(), S, ClassSubjectInput.parse({ classId: String(id.six), subjectId: String(subjectId), groupId: "", type: "COMPULSORY", writtenFull: "100", writtenPass: "", mcqFull: "", mcqPass: "", practicalFull: "", practicalPass: "", sortOrder: "" }), actor);
  }
  id.b1 = (await db.subject.findFirstOrThrow({ where: { schoolId: S, code: "101" } })).id;

  const staff = async (schoolId: number, nameEn: string, nameBn: string | null, phone: string, roles: ("TEACHER" | "CLASS_TEACHER")[] | null, isActive = true) => {
    const user = roles ? await db.user.create({ data: { schoolId, phone, roles: { create: roles.map((role) => ({ role })) } } }) : null;
    return (await db.staff.create({ data: { schoolId, nameEn, nameBn, designation: "Teacher", phone, isActive, userId: user?.id } })).id;
  };
  id.rahima = await staff(S, "Rahima Khatun", "রহিমা খাতুন", "01711000001", ["TEACHER", "CLASS_TEACHER"]);
  id.karim = await staff(S, "Karim", "করিম", "01711000002", ["TEACHER"]);
  id.nologin = await staff(S, "Nologin", null, "01711000003", null);
  id.gone = await staff(S, "Gone", null, "01711000004", ["TEACHER"], false);
  id.twin1 = await staff(S, "Twin", null, "01711000006", ["TEACHER"]);
  id.twin2 = await staff(S, "Twin", null, "01711000007", ["TEACHER"]);
  id.stranger = await staff(other, "Stranger", null, "01711000005", ["TEACHER"]);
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

const HEAD = "class,section,subject_code,teacher,shift,session\n";

describe("teachers from a CSV", () => {
  it("finds the class, section, subject and teacher — or says why not", async () => {
    expect(
      await plan(
        HEAD +
          [
            "ষষ্ঠ শ্রেণি,খ,শ্রেণি শিক্ষক,01711000001,,", // by mobile
            "Class Six,খ,109,করিম,,", // by Bangla name
            "ষষ্ঠ,খ,101+102,Rahima Khatun,,", // both papers
            "ষষ্ঠ,ক,109,01711000002,,", // two sections named ক
            "ষষ্ঠ,ক,109,01711000002,দিবা,", // the day one
            "ষষ্ঠ,খ,136,01711000002,,", // not studied
            "ষষ্ঠ,খ,999,01711000002,,",
            "Class Ninety,খ,109,01711000002,,", // no such class
            "ষষ্ঠ,গ,109,01711000002,,",
            "ষষ্ঠ,খ,102,Twin,,",
            "ষষ্ঠ,খ,102,01711000005,,", // another school's staff
            "ষষ্ঠ,ক,101,01711000004,দিবা,", // inactive
            "ষষ্ঠ,ক,102,Nologin,দিবা,", // no teacher role: allowed, warned
            "ষষ্ঠ,খ,109,01711000001,,", // same slot as line 3, another teacher
            "ষষ্ঠ,খ,109,করিম,,2030",
          ].join("\n"),
      ),
    ).toEqual([
      "new", "new", "new", "error sectionAmbiguous", "new", "error notStudied", "error subjectUnknown",
      "error classUnknown", "error sectionUnknown", "error teacherAmbiguous", "error teacherUnknown", "error staffOff", "new noTeachingRole",
      "error dupInFile:3", "error sessionUnknown",
    ]);
  });

  it("saves in one go: empty slots filled, another teacher replaced, nothing removed; logged", async () => {
    await db.teacherSubjectAssignment.create({ data: { sessionId: id.s2026, sectionId: id.kha, subjectId: id.math, staffId: id.rahima } });
    const csv = HEAD + "ষষ্ঠ,খ,শ্রেণি শিক্ষক,01711000001,,\nষষ্ঠ,খ,109,01711000002,,\nষষ্ঠ,খ,101,করিম,,\nষষ্ঠ,ক,109,করিম,দিবা,2027\n";
    const p = await planTeacherImport(sdb(), lines(csv));
    expect(p.map((l) => l.status)).toEqual(["new", "change", "new", "new"]);
    expect(p[1].before?.nameEn).toBe("Rahima Khatun");
    const r = await importTeachers(sdb(), S, lines(csv), actor);
    expect(r.saved).toBe(4);
    expect(await db.classTeacherAssignment.findMany({ where: { sectionId: id.kha }, select: { sessionId: true, staffId: true } })).toEqual([{ sessionId: id.s2026, staffId: id.rahima }]);
    const subs = await db.teacherSubjectAssignment.findMany({ where: { section: { schoolId: S } }, orderBy: [{ sessionId: "asc" }, { subjectId: "asc" }], select: { sessionId: true, sectionId: true, subjectId: true, staffId: true } });
    expect(subs).toEqual([
      { sessionId: id.s2026, sectionId: id.kha, subjectId: id.math, staffId: id.karim },
      { sessionId: id.s2026, sectionId: id.kha, subjectId: id.b1, staffId: id.karim },
      { sessionId: id.s2027, sectionId: id.kaDay, subjectId: id.math, staffId: id.karim },
    ]);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "IMPORT", entity: "TeacherAssignment" } });
    expect(log.before).toEqual({ "2026 · Class Six-খ · 109": "Rahima Khatun" });
    // again: all already there
    expect((await planTeacherImport(sdb(), lines(csv))).map((l) => l.status)).toEqual(["same", "same", "same", "same"]);
    expect((await importTeachers(sdb(), S, lines(csv), actor)).saved).toBe(0);
  });

  it("another school sees none of it", async () => {
    const p = await planTeacherImport(forSchool(other), lines(HEAD + "ষষ্ঠ,খ,109,01711000002,,\n"));
    expect(p[0].errors).toEqual(["noCurrentSession", "sectionUnknown", "subjectUnknown", "teacherUnknown"]);
  });
});
