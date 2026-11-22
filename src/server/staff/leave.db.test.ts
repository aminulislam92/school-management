// npm run test:db — staff leave (T8)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { saveStaffAttendance, staffAttendanceDay, staffAttendanceMonth } from "./attendance";
import {
  applyLeave, cancelLeave, decideLeave, deleteLeaveType, leaveBalanceSheet, leaveRegisterOf, leaveRequestList, leaveToday, listLeaveTypes, myLeave, revokeLeave, saveLeaveOpenings, saveLeaveType,
} from "./leave";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const type: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-11-12"; // a Thursday; Fri + Sat are off, 2026-11-17 (Tue) a holiday
const apply = (staffId: number, typeId: number, from: string, to: string, opts: { approveNow?: boolean } = {}) =>
  applyLeave(sdb(), S, actor, staffId, { typeId, from, to, reason: "family matter" }, { ...opts, today: TODAY });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `LV ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 10, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `lv-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "ছুটি স্কুল", nameEn: "LV School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`lv-${run}`);
  other = await make(`lv2-${run}`);
  await db.schoolSetting.update({ where: { schoolId: S }, data: { weeklyHolidays: ["FRI", "SAT"] } });
  await db.holiday.create({ data: { schoolId: S, date: dateOnly("2026-11-17"), title: "Test Day" } });
  await db.staff.updateMany({ where: { schoolId: S }, data: { isActive: false } }); // the admin's own row
  const staff = (schoolId: number, nameEn: string, phone: string) => db.staff.create({ data: { schoolId, nameEn, designation: "Teacher", phone } }).then((s) => s.id);
  id.anna = await staff(S, "Anna", "01711000011");
  id.bilal = await staff(S, "Bilal", "01711000012");
  id.stranger = await staff(other, "Stranger", "01711000013");
  for (const t of await listLeaveTypes(sdb())) type[t.nameEn] = t.id;
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.leaveRequest.deleteMany({ where });
    await db.leaveOpening.deleteMany({ where });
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

describe("leave types", () => {
  it("a new school starts with five kinds; casual has 20 days a year", async () => {
    const t = await listLeaveTypes(sdb());
    expect(t.map((x) => [x.nameEn, x.daysPerYear])).toEqual([
      ["Casual leave", 20], ["Sick leave", null], ["Maternity leave", null], ["Leave without pay", null], ["Other leave", null],
    ]);
  });

  it("names are unique; a used type can't be deleted", async () => {
    expect(await saveLeaveType(sdb(), S, null, { nameBn: "নৈমিত্তিক ছুটি", nameEn: "Casual 2", daysPerYear: 5, sortOrder: 9, prorateFirstYear: false }, actor)).toMatchObject({ ok: false, error: "nameTaken" });
    const r = await saveLeaveType(sdb(), S, null, { nameBn: "পরীক্ষার ছুটি", nameEn: "Exam leave", daysPerYear: 3, sortOrder: 9, prorateFirstYear: false }, actor);
    expect(r.ok).toBe(true);
    if (r.ok) expect(await deleteLeaveType(sdb(), S, r.id!, actor)).toEqual({ ok: true }); // never used
  });
});

describe("applying and deciding", () => {
  it("counts only school days, refuses a range with none, and overlaps", async () => {
    // Thu 19 – Tue 24: Fri 20, Sat 21 off → Thu, Sun, Mon, Tue = 4
    const a = await apply(id.anna, type["Casual leave"], "2026-11-19", "2026-11-24");
    expect(a).toMatchObject({ ok: true, days: 4, over: 0, approved: false });
    expect(await apply(id.anna, type["Sick leave"], "2026-11-24", "2026-11-25")).toEqual({ ok: false, error: "overlap", field: "from" });
    expect(await apply(id.anna, type["Sick leave"], "2026-11-20", "2026-11-21")).toEqual({ ok: false, error: "noSchoolDays", field: "to" });
    // 17 Nov is a holiday: Mon 16 – Wed 18 = 2 days
    expect(await apply(id.bilal, type["Sick leave"], "2026-11-16", "2026-11-18")).toMatchObject({ ok: true, days: 2 });
  });

  it("approving marks the days already in the sheet as LEAVE; later days show from the request", async () => {
    // Bilal was marked present on Mon 9 and Tue 10, then the admin approves sick leave for 9–13 after the fact
    expect(await saveStaffAttendance(sdb(), S, { date: "2026-11-09", marks: { [id.anna]: "PRESENT", [id.bilal]: "PRESENT" } }, actor, TODAY)).toMatchObject({ ok: true });
    expect(await saveStaffAttendance(sdb(), S, { date: "2026-11-10", marks: { [id.anna]: "PRESENT", [id.bilal]: "ABSENT" } }, actor, TODAY)).toMatchObject({ ok: true });
    const r = await apply(id.bilal, type["Sick leave"], "2026-11-09", "2026-11-15", { approveNow: true });
    expect(r).toMatchObject({ ok: true, days: 5, approved: true }); // Mon–Thu + Sun (Fri, Sat off)
    const rows = await db.staffAttendance.findMany({ where: { staffId: id.bilal }, orderBy: { date: "asc" }, select: { status: true } });
    expect(rows.map((x) => x.status)).toEqual(["LEAVE", "LEAVE"]);
    // today (12th) nobody marked: the day sheet starts Bilal as on leave
    const day = await staffAttendanceDay(sdb(), TODAY);
    expect(day.staff.find((s) => s.id === id.bilal)).toMatchObject({ status: null, onLeave: true });
    expect(day.staff.find((s) => s.id === id.anna)).toMatchObject({ onLeave: false });
    // the month grid: 9, 10 saved; 11, 12 from the request; the 15th is after today → empty
    const m = await staffAttendanceMonth(sdb(), "2026-11", TODAY);
    const b = m.staff.find((s) => s.id === id.bilal)!;
    expect([9, 10, 11, 12, 15].map((d) => b.statuses[d - 1])).toEqual(["LEAVE", "LEAVE", "LEAVE", "LEAVE", null]);
    expect(b.tally.leave).toBe(4);
    const log = await db.auditLog.findFirst({ where: { schoolId: S, entity: "StaffAttendance", entityId: `leave ${r.ok ? r.id : 0}` } });
    expect(log?.action).toBe("UPDATE");
  });

  it("the admin decides once; approving warns past the quota", async () => {
    await db.leaveType.update({ where: { id: type["Casual leave"] }, data: { daysPerYear: 3 } });
    const pending = (await leaveRequestList(sdb(), { status: "PENDING", staffId: null, year: 2026 })).find((r) => r.staffId === id.anna)!;
    expect(pending.over).toBe(1); // 4 asked, 3 allowed
    expect(await decideLeave(sdb(), S, pending.id, { approve: true, note: null }, actor, TODAY)).toEqual({ ok: true, over: 1 });
    expect(await decideLeave(sdb(), S, pending.id, { approve: false, note: "x" }, actor, TODAY)).toEqual({ ok: false, error: "notPending" });
    await db.leaveType.update({ where: { id: type["Casual leave"] }, data: { daysPerYear: 20 } });
    const bilalSick = (await leaveRequestList(sdb(), { status: "PENDING", staffId: id.bilal, year: 2026 }))[0];
    // overlaps the approved 9–15? no (16–18): decline with a note
    expect(await decideLeave(sdb(), S, bilalSick.id, { approve: false, note: "exam week" }, actor, TODAY)).toEqual({ ok: true, over: 0 });
    expect(await db.leaveRequest.findUnique({ where: { id: bilalSick.id }, select: { status: true, note: true, decidedById: true } })).toEqual({ status: "DECLINED", note: "exam week", decidedById: actor });
  });

  it("the applicant cancels while waiting or before it starts; the admin revokes", async () => {
    const annaUser = (await db.user.create({ data: { schoolId: S, email: `anna-${run}@x.test` } })).id;
    await db.staff.update({ where: { id: id.anna }, data: { userId: annaUser } });
    const approvedAnna = (await leaveRequestList(sdb(), { status: "APPROVED", staffId: id.anna, year: 2026 }))[0];
    // starts on the 19th, today is the 12th → may still withdraw it
    expect(await cancelLeave(sdb(), S, approvedAnna.id, annaUser, TODAY)).toEqual({ ok: true });
    // Bilal's started sick leave: not his to cancel now (and Anna's login can't touch it)
    const bilalLeave = (await leaveRequestList(sdb(), { status: "APPROVED", staffId: id.bilal, year: 2026 }))[0];
    expect(await cancelLeave(sdb(), S, bilalLeave.id, annaUser, TODAY)).toEqual({ ok: false, error: "notFound" });
    expect(await revokeLeave(sdb(), S, bilalLeave.id, "wrong dates", actor)).toEqual({ ok: true });
    expect(await db.staffAttendance.count({ where: { staffId: id.bilal } })).toBe(0); // the LEAVE marks are gone
    expect((await staffAttendanceDay(sdb(), TODAY)).staff.find((s) => s.id === id.bilal)?.onLeave).toBe(false);
  });

  it("balances, the dashboard and the sheet", async () => {
    const r = await apply(id.anna, type["Casual leave"], "2026-11-12", "2026-11-12", { approveNow: true });
    expect(r).toMatchObject({ ok: true, days: 1 });
    const mine = await myLeave(sdb(), id.anna, 2026);
    expect(mine.balances.find((b) => b.typeId === type["Casual leave"])).toEqual({ typeId: type["Casual leave"], quota: 20, taken: 1, waiting: 0, left: 19 });
    const dash = await leaveToday(sdb(), TODAY);
    expect(dash.pending).toBe(0);
    expect(dash.onLeave.map((x) => x.staff.nameEn)).toEqual(["Anna"]);
    const sheet = await leaveBalanceSheet(sdb(), 2026);
    expect(sheet.staff.find((s) => s.id === id.anna)?.taken).toBe(1);
  });
});

describe("the register (T8.7)", () => {
  it("prorates the joining year, counts the opening, and goes month by month", async () => {
    await db.staff.update({ where: { id: id.anna }, data: { joiningDate: dateOnly("2026-07-26"), grade: "10" } });
    await db.leaveType.update({ where: { id: type["Casual leave"] }, data: { prorateFirstYear: true } });
    expect(await saveLeaveOpenings(sdb(), S, id.anna, 2026, { [type["Casual leave"]]: 3, [type["Sick leave"]]: 0 }, "paper register", actor)).toEqual({ ok: true, changed: 1 });
    expect(await saveLeaveOpenings(sdb(), S, id.anna, 2026, { [type["Casual leave"]]: 3 }, null, actor)).toEqual({ ok: true, changed: 0 });
    const r = (await leaveRegisterOf(sdb(), id.anna, 2026))!;
    expect(r.staff).toMatchObject({ nameEn: "Anna", grade: "10", joiningDate: "2026-07-26" });
    const casual = r.types.find((t) => t.id === type["Casual leave"])!;
    expect(casual.daysPerYear).toBe(10); // July–December of 20
    const at = (cells: { typeId: number }[]) => cells.find((c) => c.typeId === type["Casual leave"]);
    expect(at(r.opening)).toEqual({ typeId: type["Casual leave"], start: 10, taken: 3, left: 7, total: 3 });
    const nov = r.months[10];
    expect(nov.lines.map((l) => [l.from, l.to, l.days])).toEqual([["2026-11-12", "2026-11-12", 1]]); // the casual day approved above
    expect(at(nov.cells)).toEqual({ typeId: type["Casual leave"], start: 7, taken: 1, left: 6, total: 4 });
    expect(at(r.total)).toMatchObject({ taken: 4, left: 6 });
    expect(r.deciders[nov.lines[0].id]).toMatchObject({ nameEn: expect.any(String) });
    const mine = await myLeave(sdb(), id.anna, 2026);
    expect(mine.balances.find((b) => b.typeId === type["Casual leave"])).toEqual({ typeId: type["Casual leave"], quota: 10, taken: 4, waiting: 0, left: 6 });
    // a type with an opening counts as used
    expect(await deleteLeaveType(sdb(), S, type["Casual leave"], actor)).toEqual({ ok: false, error: "leaveTypeUsed" });
  });

  it("splits a leave across New Year by its dates", async () => {
    // Thu 31 Dec 2026 – Sun 3 Jan 2027; Fri and Sat off → 31 Dec and 3 Jan
    const r = await apply(id.anna, type["Sick leave"], "2026-12-31", "2027-01-03", { approveNow: true });
    expect(r).toMatchObject({ ok: true, days: 2 });
    const sick = (y: number) => myLeave(sdb(), id.anna, y).then((m) => m.balances.find((b) => b.typeId === type["Sick leave"])?.taken);
    expect(await sick(2026)).toBe(1);
    expect(await sick(2027)).toBe(1);
    const reg = (await leaveRegisterOf(sdb(), id.anna, 2027))!;
    expect(reg.months[0].lines.map((l) => [l.from, l.to, l.days])).toEqual([["2027-01-01", "2027-01-03", 1]]);
  });
});

describe("other schools", () => {
  it("can't see or decide this school's leave, nor apply for its staff", async () => {
    expect(await leaveRegisterOf(forSchool(other), id.anna, 2026)).toBeNull();
    const mine = await leaveRequestList(sdb(), { status: "ALL", staffId: null, year: 2026 });
    expect(mine.length).toBeGreaterThan(0);
    expect(await leaveRequestList(forSchool(other), { status: "ALL", staffId: null, year: 2026 })).toEqual([]);
    expect(await decideLeave(forSchool(other), other, mine[0].id, { approve: true, note: null }, actor, TODAY)).toEqual({ ok: false, error: "notFound" });
    const r = await applyLeave(forSchool(other), other, actor, id.anna, { typeId: type["Casual leave"], from: "2026-12-01", to: "2026-12-01", reason: "x x x" }, { today: TODAY });
    expect(r).toMatchObject({ ok: false, error: "staff" });
  });
});

describe("the bell (T14.3)", () => {
  it("a waiting request tells the school's admins; the answer tells the person who logs in", async () => {
    const u = await db.user.create({ data: { schoolId: S, email: `bilal-${run}@x.test`, roles: { create: [{ role: "TEACHER" }] } } });
    await db.staff.update({ where: { id: id.bilal }, data: { userId: u.id } });
    const r = await apply(id.bilal, type["Sick leave"], "2027-02-01", "2027-02-02");
    expect(r.ok).toBe(true);
    const reqId = r.ok ? r.id : 0;
    const told = await db.notification.findMany({ where: { schoolId: S, refKey: `leave:${reqId}` }, select: { kind: true, params: true, link: true, user: { select: { roles: { select: { role: true } } } } } });
    expect(told.length).toBeGreaterThan(0);
    expect(told.every((n) => n.kind === "leave.requested" && n.link === "/admin/leave/requests" && n.user.roles.some((x) => x.role === "ADMIN"))).toBe(true);
    expect(told[0].params).toEqual({ name: "Bilal" });
    expect(await decideLeave(sdb(), S, reqId, { approve: false, note: "busy week" }, actor, TODAY)).toMatchObject({ ok: true });
    expect(await db.notification.findMany({ where: { userId: u.id }, select: { kind: true, params: true } })).toEqual([{ kind: "leave.decided", params: { status: "DECLINED" } }]);
    expect(await db.notification.count({ where: { schoolId: other } })).toBe(0);
  });
});
