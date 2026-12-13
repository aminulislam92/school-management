// npm run test:db — the school panel's search: a teacher finds only students of their own classes,
// the office finds guardians by phone, receipts only for who takes fees, never another school's rows.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { AdmissionInput, admitStudent } from "@/server/students/admission";
import { panelSearch, type PanelWords } from "./panel-search";

const run = Date.now().toString(36);
let S: number;
let O: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const year = new Date().getFullYear();
const words: PanelWords = { navNames: (k) => [k], navTitle: (k) => k, innerTitle: (k) => k, num: String, money: (m) => m };
const as = (roles: Role[], userId = actor, schoolId = S) => ({ id: userId, schoolId, roles });
const found = async (who: ReturnType<typeof as>, q: string, kind?: string) =>
  (await panelSearch(who, q, words)).filter((h) => !kind || h.kind === kind).map((h) => h.title);

async function admit(schoolId: number, nameBn: string, nameEn: string, sectionId: number, roll: number, phone: string, sessionId: number) {
  const r = await admitStudent(
    forSchool(schoolId), schoolId,
    AdmissionInput.parse({
      student: { nameBn, nameEn, dateOfBirth: "2014-03-15", gender: "MALE", religion: "ISLAM", bloodGroup: "", birthRegNo: "", presentAddress: "", permanentAddress: "", sameAddress: false, previousSchool: "", admissionDate: `${year}-01-05` },
      guardians: [{ relation: "FATHER", name: `${nameBn}র বাবা`, phone, nid: "", occupation: "", isPrimary: true }],
      enrollment: { sessionId: String(sessionId), sectionId: String(sectionId), roll: String(roll), groupId: "", electiveSubjectIds: [], optionalSubjectId: "" },
    }),
    actor,
    { acceptWarnings: true },
  );
  if (!r.ok) throw new Error(`admit ${nameBn}: ${JSON.stringify(r)}`);
  return r.studentId;
}

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Find ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: ["fees"] } })).id;
  actor = (await db.user.create({ data: { email: `find-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "খোঁজ স্কুল", nameEn: "Find School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`find-${run}`);
  O = await make(`find2-${run}`);
  const setup = async (schoolId: number) => {
    const session = (await db.academicSession.findFirstOrThrow({ where: { schoolId, type: "SCHOOL", isCurrent: true } })).id;
    const six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId, order: 9 } })).id;
    const sec = (name: string) => db.section.create({ data: { schoolId, classId: six, name } }).then((s) => s.id);
    return { session, a: await sec("A"), b: await sec("B") };
  };
  const s = await setup(S);
  const o = await setup(O);
  id.session = s.session;
  id.rahim = await admit(S, "রহিম উদ্দিন", "Rahim Uddin", s.a, 1, "01711111111", s.session);
  id.rahima = await admit(S, "রহিমা খাতুন", "Rahima Khatun", s.b, 1, "01722222222", s.session);
  await admit(O, "রহিম অন্য", "Rahim Other", o.a, 1, "01733333333", o.session);
  // a class teacher of Six A only
  id.teacher = (await db.user.create({ data: { schoolId: S, email: `ft-${run}@x.test` } })).id;
  id.staff = (await db.staff.create({ data: { schoolId: S, userId: id.teacher, nameBn: "সালমা শিক্ষক", nameEn: "Salma", designation: "সহকারী শিক্ষক", phone: "01799999999" } })).id;
  await db.classTeacherAssignment.create({ data: { sessionId: s.session, sectionId: s.a, staffId: id.staff } });
  const enrollment = (await db.enrollment.findFirstOrThrow({ where: { studentId: id.rahim } })).id;
  await db.payment.create({ data: { schoolId: S, receiptNo: `R-${year}-004321`, enrollmentId: enrollment, amount: "500", method: "CASH", paidAt: new Date(), collectedById: actor } });
}, 120_000);

afterAll(async () => {
  for (const schoolId of [S, O]) {
    const where = { schoolId };
    await db.payment.deleteMany({ where });
    await db.classTeacherAssignment.deleteMany({ where: { section: where } });
    await db.enrollmentSubject.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.guardian.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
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

describe("the panel's search", () => {
  it("the office finds every student of this school, not another school's", async () => {
    expect((await found(as(["ADMIN"]), "রহিম", "student")).sort()).toEqual(["রহিম উদ্দিন", "রহিমা খাতুন"]);
  });

  it("a teacher: only students of their own section", async () => {
    expect(await found(as(["CLASS_TEACHER"], id.teacher), "রহিম", "student")).toEqual(["রহিম উদ্দিন"]);
    expect(await found(as(["CLASS_TEACHER"], id.teacher), "রহিম", "guardian")).toEqual([]);
  });

  it("a guardian's phone finds the student and, for the office, the guardian", async () => {
    expect(await found(as(["ADMIN"]), "01722222222", "student")).toEqual(["রহিমা খাতুন"]);
    expect(await found(as(["OFFICE_STAFF"]), "01722222222", "guardian")).toEqual(["রহিমা খাতুনর বাবা"]);
  });

  it("receipts only for who takes fees (and a plan with fees); staff only for the admin; a student's fee button", async () => {
    expect(await found(as(["ACCOUNTANT"]), "4321", "receipt")).toEqual([`R-${year}-004321`]);
    expect(await found(as(["OFFICE_STAFF"]), "4321", "receipt")).toEqual([]);
    expect(await found(as(["ADMIN"]), "সালমা", "staff")).toEqual(["সালমা শিক্ষক"]);
    expect(await found(as(["ACCOUNTANT"]), "সালমা", "staff")).toEqual([]);
    const row = (await panelSearch(as(["ACCOUNTANT"]), "রহিম উদ্দিন", words)).find((h) => h.kind === "student");
    expect(row?.actions?.map((a) => a.key)).toEqual(["collect"]);
  });
});
