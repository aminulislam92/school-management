// npm run test:db — a staff member's own profile changes (T11.5): asked, replaced, withdrawn,
// approved (applied through the profile's saves; the mobile changes the login too), declined only
// with a reason, a removed line, another school's requests never seen.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { askChange, decideChange, listChanges, myChanges, ownStaff, pendingChanges, withdrawChange } from "./change-requests";
import { EducationInput } from "./profile-schema";
import { saveRow } from "./profile";

const run = Date.now().toString(36);
let S: number;
let other: number;
let superUser: number;
let planId: number;
let admin: number;
let teacherUser: number;
let teacher: number;
const sdb = () => forSchool(S);
const TODAY = "2026-11-21";
const contact = (o: Record<string, string> = {}) => ({ phone: "01711000201", email: `rahima-${run}@x.test`, emergencyName: "", emergencyRelation: "", emergencyPhone: "", ...o });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Chg ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  superUser = (await db.user.create({ data: { email: `chg-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "অনুরোধ স্কুল", nameEn: "Request School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Head Teacher", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      superUser,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`chg-${run}`);
  other = await make(`chg2-${run}`);
  admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  teacherUser = (await db.user.create({ data: { schoolId: S, phone: "01711000201", email: `rahima-${run}@x.test`, roles: { create: { role: "TEACHER" } } } })).id;
  teacher = (await db.staff.create({ data: { schoolId: S, userId: teacherUser, nameEn: "Rahima Khatun", designation: "সহকারী শিক্ষক", phone: "01711000201", email: `rahima-${run}@x.test`, category: "TEACHER" } })).id;
  await db.staff.create({ data: { schoolId: S, nameEn: "Someone Else", designation: "অফিস সহায়ক", phone: "01711000299", category: "STAFF" } });
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.staff.deleteMany({ where }); // the requests and rows go with it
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
}, 60_000);

describe("profile change requests (T11.5)", () => {
  it("the login's own staff row; nothing asked when nothing changes", async () => {
    expect((await ownStaff(sdb(), teacherUser))?.id).toBe(teacher);
    expect(await ownStaff(forSchool(other), teacherUser)).toBeNull();
    expect(await askChange(sdb(), S, teacher, teacherUser, "CONTACT", "set", null, contact(), TODAY)).toEqual({ ok: false, errors: { form: "same" } });
    expect(await askChange(sdb(), S, teacher, teacherUser, "CONTACT", "set", null, contact({ phone: "123" }), TODAY)).toEqual({ ok: false, errors: { phone: "phone" } });
  });

  it("asking again replaces the waiting one; withdrawn; approved: the profile and the login change", async () => {
    const a = await askChange(sdb(), S, teacher, teacherUser, "CONTACT", "set", null, contact({ phone: "01811000202" }), TODAY);
    expect(a.ok).toBe(true);
    const b = await askChange(sdb(), S, teacher, teacherUser, "CONTACT", "set", null, contact({ phone: "01811000203", emergencyName: "করিম", emergencyRelation: "স্বামী", emergencyPhone: "01911000204" }), TODAY);
    if (!a.ok || !b.ok) throw new Error("ask");
    expect((await db.staffChangeRequest.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("WITHDRAWN");
    expect(await pendingChanges(sdb(), teacher)).toBe(1);
    expect((await myChanges(sdb(), teacher)).map((c) => c.id)).toEqual([b.id]); // a replaced one isn't shown

    // another school's office can't see or decide it
    expect((await listChanges(forSchool(other))).waiting).toEqual([]);
    expect((await decideChange(forSchool(other), other, b.id, true, null, admin)).ok).toBe(false);

    const { waiting } = await listChanges(sdb());
    expect(waiting[0].before?.phone).toBe("01711000201");
    expect(waiting[0].after?.phone).toBe("01811000203");

    expect(await decideChange(sdb(), S, b.id, true, null, admin)).toEqual({ ok: true });
    const s = await db.staff.findUniqueOrThrow({ where: { id: teacher } });
    expect([s.phone, s.emergencyName, s.emergencyPhone]).toEqual(["01811000203", "করিম", "01911000204"]);
    expect((await db.user.findUniqueOrThrow({ where: { id: teacherUser } })).phone).toBe("01811000203");
    expect((await decideChange(sdb(), S, b.id, true, null, admin)).ok).toBe(false); // decided once

    const c = await askChange(sdb(), S, teacher, teacherUser, "ADDRESS", "set", null, { presentAddress: "বাড়ি ১২, রোড ৩, মিরপুর, ঢাকা", sameAddress: "on" }, TODAY);
    if (!c.ok) throw new Error("ask address");
    expect((await withdrawChange(sdb(), S, teacher, c.id, teacherUser)).ok).toBe(true);
    expect((await withdrawChange(sdb(), S, teacher, c.id, teacherUser)).ok).toBe(false);
  });

  it("a taken mobile isn't applied; declining needs a reason", async () => {
    const a = await askChange(sdb(), S, teacher, teacherUser, "CONTACT", "set", null, contact({ phone: "01711000299" }), TODAY);
    if (!a.ok) throw new Error("ask");
    expect(await decideChange(sdb(), S, a.id, true, null, admin)).toEqual({ ok: false, errors: { phone: "phoneTaken" } });
    expect((await db.staffChangeRequest.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("PENDING");
    expect(await decideChange(sdb(), S, a.id, false, "না", admin)).toEqual({ ok: false, errors: { note: "reason" } });
    expect(await decideChange(sdb(), S, a.id, false, "ভুল", admin)).toEqual({ ok: false, errors: { note: "reason" } }); // 3 characters, 2 letters
    expect(await decideChange(sdb(), S, a.id, false, "নম্বরটি অন্যের", admin)).toEqual({ ok: true });
    const r = await db.staffChangeRequest.findUniqueOrThrow({ where: { id: a.id } });
    expect([r.status, r.note, r.decidedById]).toEqual(["DECLINED", "নম্বরটি অন্যের", admin]);
    expect((await db.staff.findUniqueOrThrow({ where: { id: teacher } })).phone).toBe("01811000203");
  });

  it("exams: add and remove through the office; a removed line can't be approved", async () => {
    const edu = { exam: "SSC", institution: "মডেল হাই স্কুল", subject: "বিজ্ঞান", year: "1996", resultKind: "DIVISION", result: "1", outOf: "" };
    expect(await askChange(sdb(), S, teacher, teacherUser, "EDUCATION", "add", null, { ...edu, year: "2030" }, TODAY)).toEqual({ ok: false, errors: { year: "future" } });
    const add = await askChange(sdb(), S, teacher, teacherUser, "EDUCATION", "add", null, edu, TODAY);
    if (!add.ok) throw new Error("ask");
    expect(await decideChange(sdb(), S, add.id, true, null, admin)).toEqual({ ok: true });
    const row = await db.staffEducation.findFirstOrThrow({ where: { staffId: teacher } });
    expect([row.exam, row.year]).toEqual(["SSC", 1996]);

    const rm = await askChange(sdb(), S, teacher, teacherUser, "EDUCATION", "remove", row.id, {}, TODAY);
    if (!rm.ok) throw new Error("ask remove");
    // the office removes it meanwhile → the request can't be applied
    const other = await saveRow(sdb(), S, teacher, "education", null, EducationInput.parse({ ...edu, exam: "HSC", year: "1998" }), admin);
    expect(other.ok).toBe(true);
    await db.staffEducation.delete({ where: { id: row.id } });
    expect(await decideChange(sdb(), S, rm.id, true, null, admin)).toEqual({ ok: false, errors: { form: "rowGone" } });
    // another staff member's line can't be asked about
    expect(await askChange(sdb(), S, teacher, teacherUser, "EDUCATION", "remove", 999_999_999, {}, TODAY)).toEqual({ ok: false, errors: { form: "notFound" } });
  });
});
