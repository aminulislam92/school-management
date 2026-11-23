// npm run test:db — the staff profile (T11.2): each part saved through sdb, the dates checked,
// teachers' fields only for teachers, the bank number sealed and never logged, the rows.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { BankInput, ContactInput, EducationInput, ExperienceInput, JobInput, PersonalInput, TrainingInput } from "./profile-schema";
import { getFileStore } from "@/server/storage";
import { listStaffDocuments, removeStaffDocument, uploadStaffDocument } from "./documents";
import { getProfile, profileSummary, removeRow, revealBankAccount, saveBank, saveContact, saveJob, savePersonal, saveRow } from "./profile";

process.env.SECRET_BOX_KEY ||= randomBytes(32).toString("base64");
const run = Date.now().toString(36);
let S: number;
let other: number;
let superUser: number;
let planId: number;
let admin: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-11-21";

const personal = (o: Record<string, string> = {}) => PersonalInput.parse({ fatherName: "আব্দুল করিম", motherName: "সালমা", dateOfBirth: "1980-05-14", gender: "MALE", religion: "ISLAM", bloodGroup: "B_POS", maritalStatus: "MARRIED", nid: "1234567890", tin: "123456789012", ...o });
const job = (o: Record<string, unknown> = {}) => JobInput.parse({ employmentType: "PERMANENT", firstJoiningDate: "2005-03-01", retirementDate: "", mainSubjectId: "", mpo: false, mpoDate: "", ntrcaRegNo: "", ntrcaYear: "", ntrcaSubject: "", ...o });
const log = async () => JSON.stringify(await db.auditLog.findMany({ where: { schoolId: S } }));

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Prof ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  superUser = (await db.user.create({ data: { email: `prof-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "প্রোফাইল স্কুল", nameEn: "Profile School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Head Teacher", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      superUser,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`prof-${run}`);
  other = await make(`prof2-${run}`);
  admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  id.teacher = (await db.staff.create({ data: { schoolId: S, nameEn: "Rahima Khatun", designation: "সহকারী শিক্ষক", phone: "01711000101", joiningDate: new Date("2010-01-01"), category: "TEACHER" } })).id;
  id.guard = (await db.staff.create({ data: { schoolId: S, nameEn: "Karim Mia", designation: "নৈশপ্রহরী", phone: "01711000102", category: "STAFF" } })).id;
  id.math = (await db.subject.create({ data: { schoolId: S, code: `9${run.slice(-2)}`, nameBn: "গণিত", nameEn: "Mathematics" } })).id;
  id.otherMath = (await db.subject.create({ data: { schoolId: other, code: `9${run.slice(-2)}`, nameBn: "গণিত", nameEn: "Mathematics" } })).id;
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.staff.deleteMany({ where }); // the rows go with it
    await db.subject.deleteMany({ where: { ...where, code: `9${run.slice(-2)}` } });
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
  await db.user.delete({ where: { id: superUser } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("the staff profile (T11.2)", () => {
  it("personal and contact: saved once, logged without the NID itself; another school's staff isn't found", async () => {
    expect(await savePersonal(sdb(), S, id.teacher, personal(), admin, TODAY)).toEqual({ ok: true, changed: true });
    expect(await savePersonal(sdb(), S, id.teacher, personal(), admin, TODAY)).toEqual({ ok: true, changed: false });
    expect(await savePersonal(sdb(), S, id.teacher, personal({ dateOfBirth: "2015-01-01" }), admin, TODAY)).toEqual({ ok: false, errors: { dateOfBirth: "tooYoung" } });
    expect(await savePersonal(forSchool(other), other, id.teacher, personal(), admin, TODAY)).toEqual({ ok: false, errors: { form: "notFound" } });
    expect(await log()).not.toContain("1234567890");
    expect(await log()).toContain("…890");
    expect(await saveContact(sdb(), S, id.teacher, ContactInput.parse({ emergencyName: "জামাল", emergencyRelation: "স্বামী", emergencyPhone: "01811000001" }), admin)).toEqual({ ok: true, changed: true });
  });

  it("job: the subject must be this school's; teachers' fields dropped for other staff; dates checked", async () => {
    expect(await saveJob(sdb(), S, id.teacher, job({ mainSubjectId: String(id.otherMath) }), admin, TODAY)).toEqual({ ok: false, errors: { mainSubjectId: "mainSubject" } });
    expect(await saveJob(sdb(), S, id.teacher, job({ mpoDate: "2008-01-01" }), admin, TODAY)).toEqual({ ok: false, errors: { mpoDate: "notMpo" } });
    expect(await saveJob(sdb(), S, id.teacher, job({ firstJoiningDate: "2012-01-01" }), admin, TODAY)).toEqual({ ok: false, errors: { firstJoiningDate: "afterJoining" } });
    expect(await saveJob(sdb(), S, id.teacher, job({ mainSubjectId: String(id.math), mpo: true, mpoDate: "2008-01-01", ntrcaRegNo: "90123456", ntrcaYear: "2006" }), admin, TODAY)).toEqual({ ok: true, changed: true });
    const p = (await getProfile(sdb(), id.teacher))!;
    expect([p.mainSubject?.nameBn, p.mpo, p.mpoDate, p.ntrcaYear]).toEqual(["গণিত", true, "2008-01-01", 2006]);
    expect(await log()).toContain("গণিত"); // the subject's name, not just its id
    expect(profileSummary(p, TODAY)).toMatchObject({ age: 46, retirement: "2040-05-14", service: { years: 21, months: 8 }, retired: false });
    // a guard keeps no MPO or subject
    expect(await saveJob(sdb(), S, id.guard, job({ mainSubjectId: String(id.math), mpo: true, mpoDate: "2008-01-01" }), admin, TODAY)).toEqual({ ok: true, changed: true });
    expect(await db.staff.findUniqueOrThrow({ where: { id: id.guard }, select: { mainSubjectId: true, mpo: true } })).toEqual({ mainSubjectId: null, mpo: false });
  });

  it("bank: the number sealed, only its last 4 kept in sight, never in the log; shown whole on request (logged)", async () => {
    const bank = (o: Record<string, unknown> = {}) => BankInput.parse({ bankName: "সোনালী ব্যাংক", bankBranch: "মতিঝিল", bankRouting: "200273456", bankAccountName: "Rahima Khatun", bankAccountNo: "0200012345678", ...o });
    expect(await saveBank(sdb(), S, id.teacher, bank(), admin)).toEqual({ ok: true, changed: true, accountChanged: true }); // T11.5: the SMS goes on this
    const raw = await db.staff.findUniqueOrThrow({ where: { id: id.teacher }, select: { bankAccountNo: true, bankAccountLast4: true } });
    expect(raw.bankAccountNo).toMatch(/^v1:/);
    expect(raw.bankAccountLast4).toBe("5678");
    expect((await getProfile(sdb(), id.teacher))!).not.toHaveProperty("bankAccountNo");
    // the same number again: nothing changed; empty keeps it
    expect(await saveBank(sdb(), S, id.teacher, bank(), admin)).toEqual({ ok: true, changed: false });
    expect(await saveBank(sdb(), S, id.teacher, bank({ bankAccountNo: "" }), admin)).toEqual({ ok: true, changed: false });
    expect(await revealBankAccount(sdb(), S, id.teacher, admin)).toBe("0200012345678");
    expect(await revealBankAccount(forSchool(other), other, id.teacher, admin)).toBeNull();
    expect(await log()).not.toContain("0200012345678");
    expect(await db.auditLog.count({ where: { schoolId: S, action: "VIEW", entity: "StaffBankAccount" } })).toBe(1);
    expect(await saveBank(sdb(), S, id.teacher, bank({ bankAccountNo: "", clearAccount: true }), admin)).toEqual({ ok: true, changed: true, accountChanged: true });
    expect(await saveBank(sdb(), S, id.teacher, bank({ bankAccountNo: "", clearAccount: true, bankBranch: "দিলকুশা" }), admin)).toEqual({ ok: true, changed: true }); // no number to remove: no SMS
    expect(await db.staff.findUniqueOrThrow({ where: { id: id.teacher }, select: { bankAccountNo: true, bankAccountLast4: true } })).toEqual({ bankAccountNo: null, bankAccountLast4: null });
  });

  it("rows: added, changed, removed; only this staff member's; no future", async () => {
    const edu = EducationInput.parse({ exam: "SSC", institution: "ঢাকা বোর্ড", subject: "বিজ্ঞান", year: "1996", resultKind: "DIVISION", result: "1", outOf: "" });
    const a = await saveRow(sdb(), S, id.teacher, "education", null, edu, admin, TODAY);
    expect(a).toMatchObject({ ok: true, changed: true });
    const rowId = a.ok ? a.rowId! : 0;
    expect(await saveRow(sdb(), S, id.teacher, "education", rowId, edu, admin, TODAY)).toEqual({ ok: true, changed: false, rowId });
    expect(await saveRow(sdb(), S, id.teacher, "education", rowId, { ...edu, year: 1997 }, admin, TODAY)).toEqual({ ok: true, changed: true, rowId });
    expect(await saveRow(sdb(), S, id.guard, "education", rowId, edu, admin, TODAY)).toEqual({ ok: false, errors: { form: "notFound" } }); // someone else's row
    expect(await saveRow(sdb(), S, id.teacher, "education", null, { ...edu, year: 2030 }, admin, TODAY)).toEqual({ ok: false, errors: { year: "future" } });
    const tr = TrainingInput.parse({ title: "বিষয়ভিত্তিক প্রশিক্ষণ", organizer: "নায়েম", fromDate: "2027-01-01", toDate: "", days: "" });
    expect(await saveRow(sdb(), S, id.teacher, "training", null, tr, admin, TODAY)).toEqual({ ok: false, errors: { fromDate: "future" } });
    const x = ExperienceInput.parse({ institution: "আলো স্কুল", designation: "সহকারী শিক্ষক", fromDate: "2005-03-01", toDate: "2009-12-31" });
    expect(await saveRow(sdb(), S, id.teacher, "experience", null, x, admin, TODAY)).toMatchObject({ ok: true });
    const p = (await getProfile(sdb(), id.teacher))!;
    expect([p.educations.map((e) => [e.exam, e.year]), p.experiences.map((e) => [e.fromDate, e.toDate])]).toEqual([[["SSC", 1997]], [["2005-03-01", "2009-12-31"]]]);
    expect(await removeRow(forSchool(other), other, id.teacher, "education", rowId, admin)).toEqual({ ok: false, errors: { form: "notFound" } });
    expect(await removeRow(sdb(), S, id.teacher, "education", rowId, admin)).toEqual({ ok: true, changed: true });
    expect(await db.staffEducation.count({ where: { staffId: id.teacher } })).toBe(0);
  });

  it("papers (T11.3): checked by content, private, removed with the file; only this staff member's", async () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
    expect(await uploadStaffDocument(sdb(), S, id.teacher, "CERTIFICATE", "SSC সনদ", Buffer.from("not a file"), admin)).toEqual({ ok: false, error: "type" });
    expect(await uploadStaffDocument(sdb(), S, id.teacher, "PASSPORT", "", pdf, admin)).toEqual({ ok: false, error: "kind" });
    expect(await uploadStaffDocument(forSchool(other), other, id.teacher, "CERTIFICATE", "", pdf, admin)).toEqual({ ok: false, error: "notFound" });
    const up = await uploadStaffDocument(sdb(), S, id.teacher, "CERTIFICATE", "  SSC   সনদ ", pdf, admin);
    expect(up).toMatchObject({ ok: true });
    const key = up.ok ? up.key : "";
    expect(key).toMatch(new RegExp(`^schools/${S}/staff/docs/[0-9a-f]{18}\\.pdf$`));
    expect((await getFileStore().get(key))?.length).toBe(pdf.length);
    const docs = await listStaffDocuments(sdb(), id.teacher);
    expect(docs.map((d) => [d.kind, d.title])).toEqual([["CERTIFICATE", "SSC সনদ"]]);
    expect(await removeStaffDocument(sdb(), S, id.guard, docs[0].id, admin)).toEqual({ ok: false }); // not the guard's
    expect(await removeStaffDocument(sdb(), S, id.teacher, docs[0].id, admin)).toEqual({ ok: true });
    expect(await getFileStore().get(key)).toBeNull();
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "StaffDocument" } })).toBe(2);
  });
});
