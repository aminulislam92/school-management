// npm run test:db — staff from a CSV: what each line will do, adding them with their logins.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { authenticate } from "@/server/auth/authenticate";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseStaffCsv } from "./staff-import-schema";
import { importStaff, planStaffImport } from "./staff";

const run = Date.now().toString(36);
let S: number;
let other: number;
let superUser: number;
let planId: number;
const sdb = () => forSchool(S);
const lines = (csv: string) => {
  const p = parseStaffCsv(csv);
  if (!p.ok) throw new Error(p.error);
  return p.lines;
};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SI ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  superUser = (await db.user.create({ data: { email: `si-${run}@x.test` } })).id;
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
  S = await make(`si-${run}`);
  other = await make(`si2-${run}`);
  // already here: a staff member, and a guardian's login on another number
  await db.staff.create({ data: { schoolId: S, nameEn: "Old Teacher", nameBn: "পুরনো শিক্ষক", designation: "Teacher", phone: "01711000001" } });
  await db.user.create({ data: { schoolId: S, phone: "01711000005" } });
  // the other school has someone with the same number: it doesn't matter here
  await db.staff.create({ data: { schoolId: other, nameEn: "Elsewhere", designation: "Teacher", phone: "01711000002" } });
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

const CSV =
  "name_en,name_bn,designation,phone,email,roles\n" +
  "Old Teacher,,Teacher,01711000001,,teacher\n" + // already a staff member: skipped
  "Rahima Khatun,রহিমা খাতুন,সহকারী শিক্ষক,01711000002,rahima@school.bd,শিক্ষক; শ্রেণি শিক্ষক\n" +
  "Salma Begum,,অফিস সহকারী,01711000003,,\n" + // no login
  "Guard Man,,প্রহরী,01711000005,,teacher\n" + // a guardian's login uses this number
  "Guard Two,,প্রহরী,01711000005,,\n"; // ... but without a login it's fine — and line 5 has the number

describe("staff from a CSV", () => {
  it("plans: new, already here, a login clash, a duplicate in the file", async () => {
    const p = await planStaffImport(sdb(), lines(CSV));
    expect(p.map((l) => [l.status, ...l.errors].join(" "))).toEqual(["exists", "new", "new", "error loginTaken", "error dupPhone:5"]);
    expect(p[0].existing).toBe("পুরনো শিক্ষক");
  });

  it("adds them in one go; logins work with the temporary password once; logged without passwords", async () => {
    const r = await importStaff(sdb(), S, lines(CSV), superUser);
    expect(r.added).toBe(2);
    expect(r.logins.map((l) => [l.phone, l.roles])).toEqual([["01711000002", ["TEACHER", "CLASS_TEACHER"]]]);
    const rahima = await db.staff.findFirstOrThrow({ where: { schoolId: S, phone: "01711000002" }, include: { user: true } });
    expect([rahima.nameBn, rahima.user?.email, rahima.user?.mustChangePassword]).toEqual(["রহিমা খাতুন", "rahima@school.bd", true]);
    expect(await authenticate({ schoolId: S, identifier: "01711000002", password: r.logins[0].tempPassword })).toMatchObject({ ok: true });
    expect((await db.staff.findFirstOrThrow({ where: { schoolId: S, phone: "01711000003" } })).userId).toBeNull();
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "IMPORT", entity: "Staff" } });
    expect(JSON.stringify(log.after)).not.toContain(r.logins[0].tempPassword);
    // again: nothing new
    const again = await importStaff(sdb(), S, lines(CSV), superUser);
    expect([again.added, again.plan.map((l) => l.status)]).toEqual([0, ["exists", "exists", "exists", "error", "error"]]);
  });

  it("T11.6: the profile's columns are saved; a guard keeps no MPO/NTRCA", async () => {
    const r = await importStaff(sdb(), S, lines(
      "name_en,designation,phone,date_of_birth,gender,blood_group,employment_type,first_joining_date,mpo_date,ntrca_reg_no,ntrca_year\n" +
        "Nasrin Sultana,সহকারী শিক্ষক,01711000071,1988-02-01,মহিলা,O+,স্থায়ী,2012-01-01,2014-07-01,100299999,2010\n" +
        "Abdul Malek,নৈশ প্রহরী,01711000072,1980-02-01,পুরুষ,A+,স্থায়ী,2005-01-01,2008-01-01,100288888,2010\n",
    ), superUser);
    expect(r.added).toBe(2);
    const t = await db.staff.findFirstOrThrow({ where: { schoolId: S, phone: "01711000071" } });
    expect([t.category, t.gender, t.bloodGroup, t.employmentType, t.mpo, t.mpoDate?.toISOString().slice(0, 10), t.ntrcaRegNo, t.ntrcaYear]).toEqual(["TEACHER", "FEMALE", "O_POS", "PERMANENT", true, "2014-07-01", "100299999", 2010]);
    const g = await db.staff.findFirstOrThrow({ where: { schoolId: S, phone: "01711000072" } });
    expect([g.category, g.dateOfBirth?.toISOString().slice(0, 10), g.mpo, g.mpoDate, g.ntrcaRegNo]).toEqual(["STAFF", "1980-02-01", false, null, null]);
  });
});
