// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { authenticate } from "@/server/auth/authenticate";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { StaffInput } from "./staff-schema";
import { createStaff, createStaffLogin, getStaff, listStaff, setStaffActive, setStaffRoles, updateStaff } from "./staff";

const run = Date.now().toString(36);
let S: number;
let other: number;
let superUser: number;
let planId: number;
let admin: number; // the school's first admin (user id), made by createSchool
const id: Record<string, number> = {};
const sdb = () => forSchool(S);

const raw = (over: Record<string, string> = {}) => ({
  nameBn: "রহিমা খাতুন", nameEn: "Rahima Khatun", designation: "সহকারী শিক্ষক", phone: "01711000001", email: "",
  joiningDate: "2020-01-15", qualification: "B.Sc., B.Ed.", indexNo: "", ...over,
});
const input = (over: Record<string, string> = {}) => StaffInput.parse(raw(over));
const login = (identifier: string, password: string) => authenticate({ schoolId: S, identifier, password });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Staff ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  superUser = (await db.user.create({ data: { email: `staff-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "স্টাফ স্কুল", nameEn: "Staff School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Head Teacher", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      superUser,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`staff-${run}`);
  other = await make(`staff2-${run}`);
  admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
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
  await db.user.delete({ where: { id: superUser } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("staff profile", () => {
  it("checks the form: names, phone, e-mail, index number", () => {
    const bad = StaffInput.safeParse(raw({ nameBn: "Rahima", nameEn: "রহিমা", phone: "0171", email: "x@", indexNo: "12ab" }));
    expect(bad.success ? [] : bad.error.issues.map((i) => i.path[0]).sort()).toEqual(["email", "indexNo", "nameBn", "nameEn", "phone"]);
    const ok = StaffInput.parse(raw({ phone: "+880 1711-000001", email: " Rahima@School.BD ", indexNo: "১২৩৪৫৬", nameBn: "" }));
    expect([ok.phone, ok.email, ok.indexNo, ok.nameBn]).toEqual(["01711000001", "rahima@school.bd", "123456", null]);
  });

  it("adds a teacher; refuses the same phone twice", async () => {
    const r = await createStaff(sdb(), S, input(), admin);
    expect(r.ok).toBe(true);
    if (r.ok) id.rahima = r.staffId;
    expect(await createStaff(sdb(), S, input({ nameEn: "Someone Else" }), admin)).toEqual({ ok: false, errors: { phone: "phoneTaken:রহিমা খাতুন" } });
    const s = await getStaff(sdb(), id.rahima);
    expect([s?.designation, s?.joiningDate, s?.qualification, s?.user]).toEqual(["সহকারী শিক্ষক", "2020-01-15", "B.Sc., B.Ed.", null]);
  });

  it("edits and logs only what changed", async () => {
    expect(await updateStaff(sdb(), S, id.rahima, input({ designation: "সিনিয়র শিক্ষক", email: "rahima@school.bd" }), admin)).toEqual({ ok: true, changed: true });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "Staff", action: "UPDATE", entityId: String(id.rahima) } });
    expect([log.before, log.after]).toEqual([{ designation: "সহকারী শিক্ষক", email: null }, { designation: "সিনিয়র শিক্ষক", email: "rahima@school.bd" }]);
    expect(await updateStaff(sdb(), S, id.rahima, input({ designation: "সিনিয়র শিক্ষক", email: "rahima@school.bd" }), admin)).toEqual({ ok: true, changed: false });
  });

  it("lists with search and active filter; another school sees none", async () => {
    const names = async (q: string, show: "active" | "inactive" | "all" = "active") => (await listStaff(sdb(), { q, show })).map((s) => s.nameEn);
    expect(await names("")).toEqual(["Head Teacher", "Rahima Khatun"]);
    expect(await names("রহিমা")).toEqual(["Rahima Khatun"]);
    expect(await names("01711")).toEqual(["Rahima Khatun"]);
    expect(await listStaff(forSchool(other), { q: "", show: "all" })).toHaveLength(1); // only its own admin
    expect(await getStaff(forSchool(other), id.rahima)).toBeNull();
  });
});

describe("login account", () => {
  it("makes a login with a one-time password; they log in with phone or e-mail and must change it", async () => {
    expect(await createStaffLogin(sdb(), S, id.rahima, [], admin)).toEqual({ ok: false, errors: { roles: "noRole" } });
    const r = await createStaffLogin(sdb(), S, id.rahima, ["TEACHER", "CLASS_TEACHER"], admin);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.tempPassword).toMatch(/^[a-zA-Z2-9]{10}$/);
    const byPhone = await login("01711-000001", r.tempPassword);
    expect(byPhone).toMatchObject({ ok: true, user: { roles: expect.arrayContaining(["TEACHER", "CLASS_TEACHER"]), mustChangePassword: true } });
    expect(await login("rahima@school.bd", r.tempPassword)).toMatchObject({ ok: true });
    const s = await getStaff(sdb(), id.rahima);
    id.rahimaUser = s!.user!.id;
    expect(await createStaffLogin(sdb(), S, id.rahima, ["TEACHER"], admin)).toEqual({ ok: false, errors: { form: "hasLogin" } });
  });

  it("refuses a login when that phone already logs in as someone else (e.g. a guardian)", async () => {
    const r = await createStaff(sdb(), S, input({ nameEn: "Karim Mia", nameBn: "", phone: "01799000000" }), admin);
    if (!r.ok) throw new Error("setup");
    id.karim = r.staffId;
    await db.user.create({ data: { schoolId: S, phone: "01799000000", roles: { create: { role: "GUARDIAN" } } } });
    expect(await createStaffLogin(sdb(), S, id.karim, ["OFFICE_STAFF"], admin)).toEqual({ ok: false, errors: { form: "loginTaken" } });
  });

  it("editing the phone also changes the login; a phone another login uses is refused", async () => {
    // Another staff member's number: "same person twice?"
    expect(await updateStaff(sdb(), S, id.rahima, input({ designation: "সিনিয়র শিক্ষক", email: "rahima@school.bd", phone: "01799000000" }), admin)).toEqual({ ok: false, errors: { phone: "phoneTaken:Karim Mia" } });
    // A number only a guardian logs in with: the login can't take it.
    await db.user.create({ data: { schoolId: S, phone: "01788000000", roles: { create: { role: "GUARDIAN" } } } });
    expect(await updateStaff(sdb(), S, id.rahima, input({ designation: "সিনিয়র শিক্ষক", email: "rahima@school.bd", phone: "01788000000" }), admin)).toEqual({ ok: false, errors: { phone: "loginTaken" } });
    expect((await getStaff(sdb(), id.rahima))?.phone).toBe("01711000001"); // nothing half-saved
    expect(await updateStaff(sdb(), S, id.rahima, input({ designation: "সিনিয়র শিক্ষক", email: "rahima@school.bd", phone: "01711000002" }), admin)).toEqual({ ok: true, changed: true });
    expect((await db.user.findUniqueOrThrow({ where: { id: id.rahimaUser } })).phone).toBe("01711000002");
  });
});

describe("roles and switching off", () => {
  const ver = async (userId: number) => (await db.user.findUniqueOrThrow({ where: { id: userId } })).sessionVersion;

  it("changes roles, logs them out, and logs the change", async () => {
    const v = await ver(id.rahimaUser);
    expect(await setStaffRoles(sdb(), S, id.rahima, ["TEACHER", "OFFICE_STAFF"], admin)).toEqual({ ok: true, changed: true });
    const roles = (await db.userRole.findMany({ where: { userId: id.rahimaUser } })).map((r) => r.role).sort();
    expect(roles).toEqual(["OFFICE_STAFF", "TEACHER"]);
    expect(await ver(id.rahimaUser)).toBe(v + 1);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "User", action: "UPDATE", entityId: String(id.rahimaUser) } });
    expect([log.before, log.after]).toEqual([{ roles: ["CLASS_TEACHER", "TEACHER"] }, { roles: ["OFFICE_STAFF", "TEACHER"] }]);
    expect(await setStaffRoles(sdb(), S, id.rahima, ["OFFICE_STAFF", "TEACHER"], admin)).toEqual({ ok: true, changed: false });
  });

  it("the only admin can't drop ADMIN; a second admin makes it possible, but never for yourself", async () => {
    const headStaff = (await db.staff.findFirstOrThrow({ where: { schoolId: S, userId: admin } })).id;
    expect(await setStaffRoles(sdb(), S, headStaff, ["TEACHER"], id.rahimaUser)).toEqual({ ok: false, errors: { roles: "lastAdmin" } });
    expect(await setStaffRoles(sdb(), S, headStaff, ["TEACHER"], admin)).toEqual({ ok: false, errors: { roles: "selfAdmin" } });
    expect(await setStaffRoles(sdb(), S, id.rahima, ["ADMIN", "TEACHER"], admin)).toEqual({ ok: true, changed: true });
    expect(await setStaffRoles(sdb(), S, headStaff, ["TEACHER"], id.rahimaUser)).toEqual({ ok: true, changed: true });
  });

  it("switching someone off stops their login; you can't switch yourself off or the last admin", async () => {
    expect(await setStaffActive(sdb(), S, id.rahima, false, id.rahimaUser)).toEqual({ ok: false, errors: { form: "self" } });
    const head = await db.staff.findFirstOrThrow({ where: { schoolId: S, userId: admin } });
    // Rahima is now the only admin: the head teacher (no longer admin) can't switch her off.
    expect(await setStaffActive(sdb(), S, id.rahima, false, admin)).toEqual({ ok: false, errors: { form: "lastAdmin" } });
    await setStaffRoles(sdb(), S, head.id, ["ADMIN"], id.rahimaUser);
    expect(await setStaffActive(sdb(), S, id.rahima, false, admin)).toEqual({ ok: true });
    const u = await db.user.findUniqueOrThrow({ where: { id: id.rahimaUser } });
    expect([u.isActive, (await getStaff(sdb(), id.rahima))?.isActive]).toEqual([false, false]);
    expect(await setStaffActive(sdb(), S, id.rahima, true, admin)).toEqual({ ok: true });
    expect((await db.user.findUniqueOrThrow({ where: { id: id.rahimaUser } })).isActive).toBe(true);
  });

  it("another school can't touch these staff", async () => {
    expect(await setStaffActive(forSchool(other), other, id.rahima, false, admin)).toEqual({ ok: false, errors: { form: "notFound" } });
    expect(await setStaffRoles(forSchool(other), other, id.rahima, ["ADMIN"], admin)).toEqual({ ok: false, errors: { form: "notFound" } });
    expect(await updateStaff(forSchool(other), other, id.rahima, input(), admin)).toEqual({ ok: false, errors: { form: "notFound" } });
  });
});
