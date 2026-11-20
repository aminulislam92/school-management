// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { AdmissionInput, admitStudent } from "@/server/students/admission";
import { GuardianEditInput, LinkGuardianInput, parseGuardianListParams } from "./guardian-schema";
import { getGuardian, linkGuardian, listGuardians, setPrimaryGuardian, unlinkGuardian, updateGuardian } from "./guardians";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const year = new Date().getFullYear();

const father = { relation: "FATHER", name: "করিম উদ্দিন", phone: "01711111111", nid: "", occupation: "কৃষক", isPrimary: true };
async function admit(schoolId: number, nameEn: string, roll: number, guardians: object[]) {
  const session = await db.academicSession.findFirstOrThrow({ where: { schoolId, isCurrent: true } });
  const section = await db.section.findFirstOrThrow({ where: { schoolId } });
  const r = await admitStudent(
    forSchool(schoolId), schoolId,
    AdmissionInput.parse({
      student: { nameBn: "শিক্ষার্থী", nameEn, dateOfBirth: "2014-03-15", gender: "MALE", religion: "ISLAM", bloodGroup: "", birthRegNo: "", presentAddress: "", permanentAddress: "", sameAddress: false, previousSchool: "", admissionDate: `${year}-01-05` },
      guardians,
      enrollment: { sessionId: String(session.id), sectionId: String(section.id), roll: String(roll), groupId: "", electiveSubjectIds: [], optionalSubjectId: "" },
    }),
    actor,
    { acceptWarnings: true },
  );
  if (!r.ok) throw new Error(`admit ${nameEn}: ${JSON.stringify(r)}`);
  return r.studentId;
}
const links = (studentId: number) =>
  db.studentGuardian.findMany({ where: { studentId }, orderBy: { id: "asc" }, select: { isPrimary: true, relation: true, guardian: { select: { name: true, phone: true } } } });
const guardianId = async (phone: string, schoolId = S) => (await db.guardian.findFirstOrThrow({ where: { schoolId, phone } })).id;
const link = (studentId: number, raw: object) => linkGuardian(sdb(), S, studentId, LinkGuardianInput.parse(raw), actor);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Grd ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `grd-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "অভিভাবক স্কুল", nameEn: "Guardian School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    const six = await db.schoolClass.findFirstOrThrow({ where: { schoolId: r.schoolId, order: 9 } });
    await db.section.create({ data: { schoolId: r.schoolId, classId: six.id, name: "A" } });
    return r.schoolId;
  };
  S = await make(`grd-${run}`);
  other = await make(`grd2-${run}`);
  // Two brothers with the same father; the elder also has the mother.
  id.rahim = await admit(S, "Rahim", 1, [father, { relation: "MOTHER", name: "রহিমা বেগম", phone: "01811111111", nid: "", occupation: "", isPrimary: false }]);
  id.karim = await admit(S, "Karim", 2, [father]);
  id.sumi = await admit(S, "Sumi", 3, [{ ...father, name: "হাসান আলী", phone: "01911111111" }]);
  id.otherStudent = await admit(other, "Other", 1, [father]); // same number, other school: another person
}, 120_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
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

describe("guardian list", () => {
  const names = async (q: string) => (await listGuardians(sdb(), parseGuardianListParams({ q }))).rows.map((g) => g.name);

  it("one row per person, with all their children", async () => {
    const r = await listGuardians(sdb(), parseGuardianListParams({}));
    expect(r.total).toBe(3);
    const f = r.rows.find((g) => g.phone === "01711111111");
    expect(f?.students.map((s) => [s.student.nameEn, s.isPrimary])).toEqual([["Rahim", true], ["Karim", true]]);
  });

  it("finds by phone (any way it's typed), name, or a child's name / Student ID", async () => {
    expect(await names("+880 1711-111111")).toEqual(["করিম উদ্দিন"]);
    expect(await names("০১৮১১")).toEqual(["রহিমা বেগম"]);
    expect(await names("হাসান")).toEqual(["হাসান আলী"]);
    expect(await names("Karim")).toEqual(["করিম উদ্দিন"]);
    expect(await names(`${year}-0003`)).toEqual(["হাসান আলী"]);
    expect(await listGuardians(forSchool(other), parseGuardianListParams({ q: "রহিমা" }))).toMatchObject({ total: 0 });
  });
});

describe("editing a guardian", () => {
  it("changes the person for every child, and logs only what changed", async () => {
    const gid = await guardianId("01911111111");
    expect(await updateGuardian(sdb(), S, gid, GuardianEditInput.parse({ name: "হাসান আলী", phone: "01911-111111", nid: "", occupation: "শিক্ষক" }), actor)).toEqual({ ok: true, changed: true });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "Guardian", entityId: String(gid) } });
    expect([log.before, log.after]).toEqual([{ occupation: "কৃষক" }, { occupation: "শিক্ষক" }]);
    expect(await updateGuardian(sdb(), S, gid, GuardianEditInput.parse({ name: "হাসান আলী", phone: "01911111111", nid: "", occupation: "শিক্ষক" }), actor)).toEqual({ ok: true, changed: false });
  });

  it("refuses a number another guardian already has", async () => {
    const gid = await guardianId("01911111111");
    expect(await updateGuardian(sdb(), S, gid, GuardianEditInput.parse({ name: "হাসান আলী", phone: "01811111111", nid: "", occupation: "" }), actor)).toEqual({ ok: false, errors: { phone: "phoneTaken:রহিমা বেগম" } });
  });

  it("another school's guardian is not found", async () => {
    const foreign = await guardianId("01711111111", other);
    expect(await getGuardian(sdb(), foreign)).toBeNull();
    expect(await updateGuardian(sdb(), S, foreign, GuardianEditInput.parse({ name: "Hacked", phone: "01700000000", nid: "", occupation: "" }), actor)).toEqual({ ok: false, errors: { form: "notFound" } });
  });
});

describe("a student's guardians", () => {
  it("changes the primary guardian: exactly one, logged with names", async () => {
    expect(await setPrimaryGuardian(sdb(), S, id.rahim, await guardianId("01811111111"), actor)).toEqual({ ok: true });
    expect((await links(id.rahim)).map((l) => [l.guardian.name, l.isPrimary])).toEqual([["করিম উদ্দিন", false], ["রহিমা বেগম", true]]);
    expect((await links(id.karim)).map((l) => l.isPrimary)).toEqual([true]); // the brother isn't touched
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "Student", entityId: String(id.rahim), action: "UPDATE" }, orderBy: { id: "desc" } });
    expect([log.before, log.after]).toEqual([{ primaryGuardian: "করিম উদ্দিন (01711111111)" }, { primaryGuardian: "রহিমা বেগম (01811111111)" }]);
  });

  it("only a guardian of this student can become primary", async () => {
    expect(await setPrimaryGuardian(sdb(), S, id.karim, await guardianId("01811111111"), actor)).toEqual({ ok: false, errors: { form: "notLinked" } });
    expect(await setPrimaryGuardian(forSchool(other), other, id.rahim, await guardianId("01811111111"), actor)).toEqual({ ok: false, errors: { form: "notLinked" } });
  });

  it("adds the mother who is already in the school (no second person with that number)", async () => {
    expect(await link(id.karim, { relation: "MOTHER", name: "অন্য নাম", phone: "+8801811111111", nid: "1990123456789", occupation: "" })).toEqual({ ok: true });
    expect((await links(id.karim)).map((l) => [l.relation, l.guardian.name, l.isPrimary])).toEqual([["FATHER", "করিম উদ্দিন", true], ["MOTHER", "রহিমা বেগম", false]]);
    expect(await db.guardian.count({ where: { schoolId: S, phone: "01811111111" } })).toBe(1);
  });

  it("adds a new person; refuses a second mother, the same person twice, and a fourth guardian", async () => {
    expect(await link(id.karim, { relation: "MOTHER", name: "নতুন মা", phone: "01722222222", nid: "", occupation: "" })).toEqual({ ok: false, errors: { relation: "twoParents" } });
    expect(await link(id.karim, { relation: "OTHER", name: "করিম", phone: "01711111111", nid: "", occupation: "" })).toEqual({ ok: false, errors: { phone: "alreadyLinked" } });
    expect(await link(id.karim, { relation: "OTHER", name: "মামা", phone: "01733333333", nid: "", occupation: "দোকানদার" })).toEqual({ ok: true });
    expect(await link(id.karim, { relation: "OTHER", name: "চাচা", phone: "01744444444", nid: "", occupation: "" })).toEqual({ ok: false, errors: { form: "tooManyGuardians" } });
  });

  it("removes a guardian, but never the primary one or the last one", async () => {
    const uncle = await guardianId("01733333333");
    expect(await unlinkGuardian(sdb(), S, id.karim, await guardianId("01711111111"), actor)).toEqual({ ok: false, errors: { form: "primaryCantRemove" } });
    expect(await unlinkGuardian(sdb(), S, id.karim, uncle, actor)).toEqual({ ok: true });
    expect((await links(id.karim)).map((l) => l.guardian.name)).toEqual(["করিম উদ্দিন", "রহিমা বেগম"]);
    expect(await db.guardian.count({ where: { id: uncle } })).toBe(1); // the person stays
    expect(await unlinkGuardian(sdb(), S, id.sumi, await guardianId("01911111111"), actor)).toEqual({ ok: false, errors: { form: "primaryCantRemove" } });
    expect(await unlinkGuardian(forSchool(other), other, id.karim, uncle, actor)).toEqual({ ok: false, errors: { form: "notLinked" } });
  });
});
