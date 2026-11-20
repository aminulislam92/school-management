// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { saveStaffAttendance, staffAttendanceDay, staffAttendanceMonth } from "./attendance";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-11-12"; // a Thursday
const save = (date: string, marks: Record<number, string>, today = TODAY) => saveStaffAttendance(sdb(), S, { date, marks }, actor, today);
const sheet = async (date: string) => (await staffAttendanceDay(sdb(), date)).staff.map((s) => `${s.nameEn}=${s.status ?? "-"}`);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SA ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 10, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `sa-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "হাজিরা স্কুল", nameEn: "SA School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`sa-${run}`);
  other = await make(`sa2-${run}`);
  await db.schoolSetting.update({ where: { schoolId: S }, data: { weeklyHolidays: ["FRI", "SAT"] } });
  await db.holiday.create({ data: { schoolId: S, date: dateOnly("2026-11-04"), title: "Test Day" } }); // a Wednesday
  // createSchool made one staff row for the admin; take it out of the way.
  await db.staff.updateMany({ where: { schoolId: S }, data: { isActive: false } });
  const staff = (schoolId: number, nameEn: string, phone: string, joiningDate?: string) =>
    db.staff.create({ data: { schoolId, nameEn, designation: "Teacher", phone, joiningDate: joiningDate ? dateOnly(joiningDate) : null } }).then((s) => s.id);
  id.anna = await staff(S, "Anna", "01711000001", "2020-01-01");
  id.bilal = await staff(S, "Bilal", "01711000002");
  id.newbie = await staff(S, "Newbie", "01711000003", "2026-11-10"); // joins on the 10th
  id.stranger = await staff(other, "Stranger", "01711000004");
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.staffAttendance.deleteMany({ where });
    await db.holiday.deleteMany({ where });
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

describe("staff attendance", () => {
  it("lists active staff who had joined; knows weekly days off and holidays", async () => {
    expect(await sheet("2026-11-09")).toEqual(["Anna=-", "Bilal=-"]); // Newbie joins on the 10th
    expect(await sheet("2026-11-10")).toEqual(["Anna=-", "Bilal=-", "Newbie=-"]);
    expect((await staffAttendanceDay(sdb(), "2026-11-06")).off).toEqual({ kind: "weekly", day: "FRI" });
    expect((await staffAttendanceDay(sdb(), "2026-11-04")).off).toEqual({ kind: "holiday", title: "Test Day" });
    expect((await staffAttendanceDay(sdb(), "2026-11-05")).off).toBeNull();
  });

  it("saves a day, edits it, and logs only the changes", async () => {
    expect(await save("2026-11-10", { [id.anna]: "PRESENT", [id.bilal]: "ABSENT", [id.newbie]: "LATE" })).toEqual({ ok: true, changed: 3 });
    expect(await sheet("2026-11-10")).toEqual(["Anna=PRESENT", "Bilal=ABSENT", "Newbie=LATE"]);
    expect(await save("2026-11-10", { [id.anna]: "PRESENT", [id.bilal]: "ABSENT", [id.newbie]: "LATE" })).toEqual({ ok: true, changed: 0 });
    expect(await save("2026-11-10", { [id.anna]: "PRESENT", [id.bilal]: "LEAVE", [id.newbie]: "LATE" })).toEqual({ ok: true, changed: 1 });
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: "StaffAttendance" }, orderBy: { id: "asc" } });
    expect(logs.map((l) => [l.action, l.entityId, l.before, l.after])).toEqual([
      ["CREATE", "2026-11-10", { [`Anna #${id.anna}`]: null, [`Bilal #${id.bilal}`]: null, [`Newbie #${id.newbie}`]: null }, { [`Anna #${id.anna}`]: "PRESENT", [`Bilal #${id.bilal}`]: "ABSENT", [`Newbie #${id.newbie}`]: "LATE" }],
      ["UPDATE", "2026-11-10", { [`Bilal #${id.bilal}`]: "ABSENT" }, { [`Bilal #${id.bilal}`]: "LEAVE" }],
    ]);
    const day = await staffAttendanceDay(sdb(), "2026-11-10");
    expect([day.taken, day.tally]).toEqual([true, { present: 1, late: 1, absent: 0, leave: 1, marked: 3, rate: 100 }]);
  });

  it("refuses future dates, days off, bad statuses and people not on the sheet", async () => {
    expect(await save("2026-11-15", { [id.anna]: "PRESENT" })).toEqual({ ok: false, error: "future" });
    expect(await save("2026-11-06", { [id.anna]: "PRESENT" })).toEqual({ ok: false, error: "offDay" });
    expect(await save("2026-11-04", { [id.anna]: "PRESENT" })).toEqual({ ok: false, error: "offDay" });
    expect(await save("2026-02-30", { [id.anna]: "PRESENT" })).toEqual({ ok: false, error: "date" });
    expect(await save("2026-11-09", { [id.anna]: "HERE" })).toEqual({ ok: false, error: "status" });
    expect(await save("2026-11-09", { [id.stranger]: "PRESENT" })).toEqual({ ok: false, error: "staff" }); // other school
    expect(await save("2026-11-09", { [id.newbie]: "PRESENT" })).toEqual({ ok: false, error: "staff" }); // not joined yet
    expect(await db.staffAttendance.count({ where: { schoolId: S, date: dateOnly("2026-11-09") } })).toBe(0);
  });

  it("someone switched off later stays on the days they have rows", async () => {
    await db.staff.update({ where: { id: id.bilal }, data: { isActive: false } });
    expect(await sheet("2026-11-10")).toEqual(["Anna=PRESENT", "Bilal=LEAVE", "Newbie=LATE"]);
    expect(await sheet("2026-11-11")).toEqual(["Anna=-", "Newbie=-"]);
    await db.staff.update({ where: { id: id.bilal }, data: { isActive: true } });
  });

  it("the month grid: off days, missed school days and totals", async () => {
    expect(await save("2026-11-11", { [id.anna]: "ABSENT", [id.bilal]: "PRESENT", [id.newbie]: "PRESENT" })).toEqual({ ok: true, changed: 3 });
    expect(await save("2026-11-12", { [id.anna]: "PRESENT", [id.bilal]: "PRESENT", [id.newbie]: "PRESENT" })).toEqual({ ok: true, changed: 3 });
    const m = await staffAttendanceMonth(sdb(), "2026-11", TODAY);
    expect(m.days).toHaveLength(30);
    expect(m.days.filter((d) => d.off).map((d) => d.date.slice(8))).toEqual(["04", "06", "07", "13", "14", "20", "21", "27", "28"]);
    expect(m.days.filter((d) => d.future).length).toBe(18);
    // From the first day ever taken (10th) to today (12th) all were taken: nothing missed.
    expect(m.missed).toEqual([]);
    // Take one earlier day: now the school days between it and the 10th count as missed
    // (not the 4th: holiday; not the 6th/7th: Fri/Sat).
    expect(await save("2026-11-02", { [id.anna]: "PRESENT" })).toEqual({ ok: true, changed: 1 });
    expect((await staffAttendanceMonth(sdb(), "2026-11", TODAY)).missed.map((d) => d.slice(8))).toEqual(["03", "05", "08", "09"]);
    expect((await staffAttendanceMonth(sdb(), "2026-10", TODAY)).missed).toEqual([]); // before the first day
    const row = (sid: number) => m.staff.find((s) => s.id === sid)!;
    expect(row(id.anna).tally).toEqual({ present: 2, late: 0, absent: 1, leave: 0, marked: 3, rate: 67 }); // before the 2nd was added
    expect(row(id.bilal).tally).toEqual({ present: 2, late: 0, absent: 0, leave: 1, marked: 3, rate: 100 });
    expect(row(id.anna).statuses.slice(9, 12)).toEqual(["PRESENT", "ABSENT", "PRESENT"]);
    expect(m.staff.map((s) => s.nameEn)).toEqual(["Anna", "Bilal", "Newbie"]);
    // The other school sees none of it.
    const theirs = await staffAttendanceMonth(forSchool(other), "2026-11", TODAY);
    expect(theirs.staff.some((s) => s.nameEn === "Stranger") && theirs.staff.every((s) => s.nameEn !== "Anna" && s.tally.marked === 0)).toBe(true);
  });
});
