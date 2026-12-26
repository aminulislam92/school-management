// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { AdmissionInput, admitStudent } from "./admission";
import { getStudentForEdit, parseEditForm, studentHistory, updateStudent } from "./edit";
import { EnrollmentInput } from "./admission-schema";
import { correctClass, planClassFix } from "./class-correction";
import { generateInvoices } from "@/server/fees/invoices";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let staffUser: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const year = new Date().getFullYear();

async function admit(nameEn: string, sectionId: number, roll: number, extra: { birthRegNo?: string; electives?: number[]; fourth?: number; schoolId?: number } = {}) {
  const schoolId = extra.schoolId ?? S;
  const session = await db.academicSession.findFirstOrThrow({ where: { schoolId, isCurrent: true } });
  const r = await admitStudent(
    forSchool(schoolId), schoolId,
    AdmissionInput.parse({
      student: { nameBn: "শিক্ষার্থী", nameEn, dateOfBirth: "2014-03-15", gender: "MALE", religion: "ISLAM", bloodGroup: "", birthRegNo: extra.birthRegNo ?? "", presentAddress: "মিরপুর", permanentAddress: "", sameAddress: true, previousSchool: "", admissionDate: `${year}-01-05` },
      guardians: [{ relation: "FATHER", name: "অভিভাবক", phone: "01711111111", nid: "", occupation: "", isPrimary: true }],
      enrollment: { sessionId: String(session.id), sectionId: String(sectionId), roll: String(roll), groupId: "", electiveSubjectIds: (extra.electives ?? []).map(String), optionalSubjectId: extra.fourth ? String(extra.fourth) : "" },
    }),
    actor,
    { acceptWarnings: true },
  );
  if (!r.ok) throw new Error(`admit ${nameEn}: ${JSON.stringify(r)}`);
  return r.studentId;
}

/** Opens the edit form, changes some boxes, submits — like the browser does. */
async function edit(studentId: number, change: Record<string, string | string[]>, opts: { acceptWarnings?: boolean; schoolId?: number; enrollmentId?: number } = {}) {
  const form = await getStudentForEdit(sdb(), studentId);
  if (!form?.enrollment) throw new Error("no form");
  const fd = new FormData();
  for (const [k, v] of Object.entries({ ...form.values, ...change })) {
    if (Array.isArray(v)) v.forEach((x) => fd.append(k, x));
    else fd.set(k, v);
  }
  fd.set("enrollmentId", String(opts.enrollmentId ?? form.enrollment.id));
  const parsed = parseEditForm(fd);
  if (!parsed.success) return { parseError: parsed.error.issues.map((i) => `${i.path.join(".")}:${i.message}`) };
  const schoolId = opts.schoolId ?? S;
  return updateStudent(forSchool(schoolId), schoolId, studentId, parsed.data, staffUser, opts);
}
const logs = (studentId: number) => db.auditLog.findMany({ where: { schoolId: S, entity: "Student", entityId: String(studentId), action: "UPDATE" }, orderBy: { id: "asc" } });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Edit ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `edit-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "এডিট স্কুল", nameEn: "Edit School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`edit-${run}`);
  other = await make(`edit2-${run}`);
  const cls = (order: number, schoolId = S) => db.schoolClass.findFirstOrThrow({ where: { schoolId, order } }).then((c) => c.id);
  id.six = await cls(9);
  id.seven = await cls(10);
  id.nine = await cls(12);
  id.science = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Science" } })).id;
  const sec = (classId: number, name: string, extra = {}) => db.section.create({ data: { schoolId: S, classId, name, ...extra } }).then((s) => s.id);
  id.sixA = await sec(id.six, "A", { capacity: 2 });
  id.sixB = await sec(id.six, "B");
  id.sevenA = await sec(id.seven, "A");
  id.nineSci = await sec(id.nine, "Science", { groupId: id.science });
  const subject = async (code: string, nameEn: string) => (await db.subject.create({ data: { schoolId: S, nameBn: nameEn, nameEn, code } })).id;
  id.bio = await subject("138", "Biology");
  id.hm = await subject("126", "Higher Math");
  for (const subjectId of [id.bio, id.hm]) await db.classSubject.create({ data: { classId: id.nine, subjectId, groupId: id.science, type: "OPTIONAL", writtenFull: 100 } });

  staffUser = (await db.user.create({ data: { schoolId: S, email: `office-${run}@x.test`, staff: { create: { schoolId: S, nameBn: "অফিস সহকারী", nameEn: "Office Staff", designation: "Office Assistant", phone: "01700000000" } } } })).id;
  id.rahim = await admit("Rahim Uddin", id.sixA, 1, { birthRegNo: "20142611523456789" });
  id.karim = await admit("Karim", id.sixA, 2);
  id.jamal = await admit("Jamal", id.sixB, 1);
  id.sumi = await admit("Sumi Akter", id.nineSci, 1, { electives: [id.bio], fourth: id.bio });
  id.otherStudent = await admit("Other", (await db.section.create({ data: { schoolId: other, classId: await cls(9, other), name: "A" } })).id, 1, { schoolId: other });
}, 120_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.enrollmentSubject.deleteMany({ where });
    await db.payment.deleteMany({ where });
    await db.invoiceLine.deleteMany({ where: { invoice: where } });
    await db.invoice.deleteMany({ where });
    await db.feeStructure.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.guardian.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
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

describe("editing a student", () => {
  it("the form starts with the saved values", async () => {
    const f = await getStudentForEdit(sdb(), id.sumi);
    expect(f?.values).toMatchObject({
      "student.nameEn": "Sumi Akter", "student.dateOfBirth": "2014-03-15", "student.sameAddress": "on",
      "enrollment.sectionId": String(id.nineSci), "enrollment.roll": "1", "enrollment.electiveSubjectIds": [String(id.bio)], "enrollment.optionalSubjectId": String(id.bio),
    });
    expect(await getStudentForEdit(forSchool(other), id.sumi)).toBeNull();
  });

  it("saving without changes writes nothing", async () => {
    expect(await edit(id.rahim, {})).toEqual({ ok: true, changed: false });
    expect(await logs(id.rahim)).toHaveLength(0);
  });

  it("logs only what changed, with old and new values", async () => {
    expect(await edit(id.rahim, { "student.nameEn": "Rahim Uddin Khan", "enrollment.roll": "5", "student.previousSchool": "মিরপুর স্কুল" })).toEqual({ ok: true, changed: true });
    const s = await db.student.findUniqueOrThrow({ where: { id: id.rahim }, include: { enrollments: true } });
    expect([s.nameEn, s.previousSchool, s.enrollments[0].roll]).toEqual(["Rahim Uddin Khan", "মিরপুর স্কুল", 5]);
    const [log] = await logs(id.rahim);
    expect([log.before, log.after, log.userId]).toEqual([
      { nameEn: "Rahim Uddin", previousSchool: null, roll: 1 },
      { nameEn: "Rahim Uddin Khan", previousSchool: "মিরপুর স্কুল", roll: 5 },
      staffUser,
    ]);
  });

  it("the parents' names: on the form, changed and logged like the rest", async () => {
    expect(await edit(id.rahim, { "student.fatherName": "আব্দুর রহমান", "student.fatherNid": "1234567890123", "student.motherNid": "12345" })).toEqual({ parseError: ["student.motherNid:nid"] });
    expect(await edit(id.rahim, {
      "student.fatherName": "আব্দুর রহমান", "student.motherName": "  সালমা   বেগম ", "student.fatherNameEn": "Abdur  Rahman", "student.fatherNid": "১২৩৪৫৬৭৮৯০১২৩",
      "student.fatherOccupation": "কৃষক", "student.fatherDead": "on",
    })).toEqual({ ok: true, changed: true });
    const s = await db.student.findUniqueOrThrow({ where: { id: id.rahim } });
    expect([s.fatherName, s.motherName, s.fatherNameEn, s.fatherNid, s.fatherOccupation, s.fatherDead, s.motherDead]).toEqual(["আব্দুর রহমান", "সালমা বেগম", "Abdur Rahman", "1234567890123", "কৃষক", true, false]);
    expect((await getStudentForEdit(sdb(), id.rahim))?.values["student.fatherDead"]).toBe("on");
    expect((await getStudentForEdit(sdb(), id.rahim))?.values["student.motherName"]).toBe("সালমা বেগম");
    const log = (await logs(id.rahim)).at(-1)!;
    expect(log.after).toMatchObject({ fatherName: "আব্দুর রহমান", motherName: "সালমা বেগম", fatherNid: "1234567890123", fatherDead: true });
  });

  it("the address picked from the list: saved as one line and as the picks, back on the form", async () => {
    const pick = {
      "student.present.division": "8", "student.present.district": "63", "student.present.upazila": "475", "student.present.union": "4400",
      "student.present.village": "চরপাড়া", "student.present.postOffice": "Jamalpur", "student.present.postCode": "2000", "student.sameAddress": "on",
    };
    expect(await edit(id.rahim, { ...pick, "student.present.union": "1" })).toEqual({ ok: false, errors: { "student.present.union": "union" } });
    expect(await edit(id.rahim, pick)).toEqual({ ok: true, changed: true });
    const s = await db.student.findUniqueOrThrow({ where: { id: id.rahim } });
    expect(s.presentAddress).toContain("চরপাড়া");
    expect(s.permanentAddress).toBe(s.presentAddress);
    expect(s.presentPlace).toMatchObject({ union: 4400, upazila: 475 });
    const f = await getStudentForEdit(sdb(), id.rahim);
    expect([f?.values["student.present.union"], f?.values["student.sameAddress"]]).toEqual(["4400", "on"]);
    expect(await edit(id.rahim, pick)).toEqual({ ok: true, changed: false }); // the same picks again: nothing to save
    const log = (await logs(id.rahim)).at(-1)!;
    expect(log.after).toMatchObject({ presentAddress: s.presentAddress });
  });

  it("moves to another section of the same class, with the same rules as admission", async () => {
    expect(await edit(id.jamal, { "enrollment.sectionId": String(id.sixA) })).toEqual({ ok: false, errors: { "enrollment.sectionId": "sectionFull:2" } });
    expect(await edit(id.karim, { "enrollment.roll": "1" })).toEqual({ ok: true, changed: true }); // full section, but it's his own seat; roll 1 is free (Rahim is 5 now)
    expect(await edit(id.rahim, { "enrollment.sectionId": String(id.sixB), "enrollment.roll": "1" })).toEqual({ ok: false, errors: { "enrollment.roll": "rollTaken" } });
    expect(await edit(id.rahim, { "enrollment.sectionId": String(id.sixB), "enrollment.roll": "2" })).toEqual({ ok: true, changed: true });
    expect((await logs(id.rahim)).at(-1)?.after).toEqual({ section: "B", roll: 2 });
  });

  it("can't move to another class (that's promotion), or to another school's section", async () => {
    expect(await edit(id.jamal, { "enrollment.sectionId": String(id.sevenA) })).toEqual({ ok: false, errors: { "enrollment.sectionId": "otherClass" } });
    const foreign = (await db.section.findFirstOrThrow({ where: { schoolId: other } })).id;
    expect(await edit(id.jamal, { "enrollment.sectionId": String(foreign) })).toEqual({ ok: false, errors: { "enrollment.sectionId": "section" } });
  });

  it("changes electives and the 4th subject; the log shows subject codes", async () => {
    expect(await edit(id.sumi, { "enrollment.electiveSubjectIds": [String(id.bio), String(id.hm)], "enrollment.optionalSubjectId": String(id.hm) })).toEqual({ ok: true, changed: true });
    const e = await db.enrollment.findFirstOrThrow({ where: { studentId: id.sumi }, include: { electives: true } });
    expect([e.optionalSubjectId, e.electives.map((x) => x.subjectId).sort()]).toEqual([id.hm, [id.bio, id.hm].sort()]);
    const [log] = await logs(id.sumi);
    expect([log.before, log.after]).toEqual([{ electives: ["138"], fourth: "138" }, { electives: ["126", "138"], fourth: "126" }]);
  });

  it("birth registration number must stay unique; own number is fine", async () => {
    expect(await edit(id.jamal, { "student.birthRegNo": "20142611523456789" })).toEqual({ ok: false, errors: { "student.birthRegNo": `birthRegTaken:${year}-0001` } });
    expect(await edit(id.rahim, { "student.nameBn": "রহিম" })).toEqual({ ok: true, changed: true });
  });

  it("warns about an odd age only when the date changes; saves after accepting", async () => {
    const r = await edit(id.jamal, { "student.dateOfBirth": "2005-01-01" });
    expect(r).toEqual({ ok: false, errors: {}, warnings: ["ageForClass"] });
    expect(await edit(id.jamal, { "student.dateOfBirth": "2005-01-01" }, { acceptWarnings: true })).toEqual({ ok: true, changed: true });
    expect(await edit(id.jamal, { "student.nameBn": "জামাল" })).toEqual({ ok: true, changed: true }); // old oddity doesn't nag again
  });

  it("a section switched off since admission doesn't block fixing a typo, but nobody new can be moved into it", async () => {
    await db.section.update({ where: { id: id.sixB }, data: { isActive: false } });
    expect(await edit(id.jamal, { "student.previousSchool": "পুরোনো স্কুল" })).toEqual({ ok: true, changed: true }); // Jamal sits in B
    expect(await edit(id.karim, { "enrollment.sectionId": String(id.sixB), "enrollment.roll": "9" })).toEqual({ ok: false, errors: { "enrollment.sectionId": "section" } });
    await db.section.update({ where: { id: id.sixB }, data: { isActive: true } });
  });

  it("refuses a stale form and another school's student", async () => {
    expect(await edit(id.karim, {}, { enrollmentId: 999999 })).toEqual({ ok: false, errors: { form: "stale" } });
    // Karim's own (valid) form, sent to another school / used for another school's student.
    const f = (await getStudentForEdit(sdb(), id.karim))!;
    const fd = new FormData();
    for (const [k, v] of Object.entries(f.values)) (Array.isArray(v) ? v : [v]).forEach((x) => fd.append(k, x));
    fd.set("enrollmentId", String(f.enrollment!.id));
    const parsed = parseEditForm(fd);
    if (!parsed.success) throw new Error("parse");
    expect(await updateStudent(forSchool(other), other, id.karim, parsed.data, staffUser)).toEqual({ ok: false, errors: { form: "notFound" } });
    expect(await updateStudent(sdb(), S, id.otherStudent, parsed.data, staffUser)).toEqual({ ok: false, errors: { form: "notFound" } });
  });

  it("history: newest first, who did it (staff name), admission included", async () => {
    const h = await studentHistory(sdb(), id.rahim);
    expect(h.map((x) => x.action)).toEqual(["UPDATE", "UPDATE", "UPDATE", "UPDATE", "UPDATE", "ADMIT"]);
    expect(h[0].after).toEqual({ nameBn: "রহিম" });
    expect([h[0].by?.nameBn, h[0].by?.nameEn]).toEqual(["অফিস সহকারী", "Office Staff"]);
    expect(h[5].by).toBeNull(); // the admitting user isn't one of this school's users
    expect(await studentHistory(forSchool(other), id.rahim)).toEqual([]);
  });
});

describe("correcting the class (T2.21)", () => {
  const en = async (sectionId: number, roll: number, o: { group?: number; electives?: number[]; fourth?: number } = {}) => {
    const session = await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } });
    return EnrollmentInput.parse({ sessionId: String(session.id), sectionId: String(sectionId), roll: String(roll), groupId: o.group ? String(o.group) : "", electiveSubjectIds: (o.electives ?? []).map(String), optionalSubjectId: o.fourth ? String(o.fourth) : "" });
  };
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  it("a class 9 student admitted to class 6: moved with group and subjects; unpaid bills made again at the new rate", async () => {
    const session = await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } });
    const fee = await db.feeType.findFirstOrThrow({ where: { schoolId: S, frequency: "MONTHLY" } });
    await db.feeStructure.createMany({ data: [{ schoolId: S, sessionId: session.id, classId: id.six, feeTypeId: fee.id, amount: "300" }, { schoolId: S, sessionId: session.id, classId: id.nine, feeTypeId: fee.id, amount: "600" }] });
    const r0 = await generateInvoices(sdb(), S, { sessionId: session.id, feeTypeId: fee.id, classIds: [id.six], enrollmentIds: [(await db.enrollment.findFirstOrThrow({ where: { studentId: id.jamal } })).id], period: { kind: "MONTHLY", from: month, to: month } }, actor, today);
    expect(r0).toMatchObject({ ok: true, made: 1 });

    // the same class: the ordinary edit does it; the roll taken: refused
    expect(await planClassFix(sdb(), id.jamal, await en(id.sixA, 9))).toMatchObject({ ok: false, code: "sameClass" });
    expect(await planClassFix(sdb(), id.jamal, await en(id.nineSci, 1, { electives: [id.bio], fourth: id.bio }))).toMatchObject({ ok: false, code: "rollTaken" });
    // class 9 needs its group's subject rule like admission does
    const plan = await planClassFix(sdb(), id.jamal, await en(id.nineSci, 2, { electives: [id.bio], fourth: id.bio }));
    expect(plan).toMatchObject({ ok: true, from: { section: "B", roll: 1 }, to: { classId: id.nine, section: "Science", roll: 2, groupEn: "Science" }, rebill: 1, examFees: 0 });

    const r = await correctClass(sdb(), S, id.jamal, await en(id.nineSci, 2, { electives: [id.bio], fourth: id.bio }), staffUser, today);
    expect(r).toMatchObject({ ok: true, made: 1 });
    const e = await db.enrollment.findFirstOrThrow({ where: { studentId: id.jamal }, include: { electives: true, invoices: true } });
    expect([e.classId, e.sectionId, e.roll, e.groupId, e.optionalSubjectId]).toEqual([id.nine, id.nineSci, 2, id.science, id.bio]);
    expect(e.electives.map((x) => x.subjectId)).toEqual([id.bio]);
    expect(e.invoices.map((i) => Number(i.totalAmount))).toEqual([600]);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "Student", entityId: String(id.jamal), action: "CLASS_FIX" } });
    expect(log.after).toMatchObject({ fromSection: "B", fromRoll: 1, section: "Science", roll: 2, groupEn: "Science", billsRemade: 1 });
  });

  it("money paid keeps the student in their class; another school's student is not found", async () => {
    const e = await db.enrollment.findFirstOrThrow({ where: { studentId: id.karim } });
    await db.payment.create({ data: { schoolId: S, receiptNo: `R-${run}`, enrollmentId: e.id, amount: "100", method: "CASH", paidAt: new Date(), collectedById: staffUser } });
    expect(await planClassFix(sdb(), id.karim, await en(id.sevenA, 1))).toMatchObject({ ok: false, code: "blocked", blocks: { payments: 1 } });
    expect(await planClassFix(forSchool(other), id.karim, await en(id.sevenA, 1))).toMatchObject({ ok: false, code: "notFound" });
  });
});
