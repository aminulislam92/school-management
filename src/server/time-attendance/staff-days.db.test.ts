// npm run test:db — staff days from the punches (T23.5): in/out/late by each one's shift; a way
// not allowed doesn't count; absent only after the day and only if the machines worked; counted
// again changes nothing; a correction (with its reason, logged) is never overwritten, and can be
// taken back; late uploads bring their day back; "N late days = 1 absent" in the month grid.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { staffAttendanceMonth } from "@/server/staff/attendance";
import { ensureIdentities } from "./people";
import { backToMachine, computeStaffDays, correctStaffDay, daysToCompute } from "./staff-days";

const run = Date.now().toString(36).toUpperCase();
const DAY = "2026-11-02";
const NEXT = "2026-11-03";
let S: number;
let device: number;
let admin: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const rowOf = (k: string) => db.staffAttendance.findFirst({ where: { staffId: id[k], date: new Date(`${DAY}T00:00:00Z`) } });
const punch = async (k: string, hhmm: string, method = "FINGER", ymd = DAY) => {
  const pin = (await db.attendanceIdentity.findFirstOrThrow({ where: { staffId: id[k] } })).pin;
  await db.attendancePunch.create({ data: { schoolId: S, deviceId: device, pin: String(pin), punchedAt: new Date(`${ymd}T${hhmm}:00+06:00`), verify: method === "CARD" ? 4 : 1, method } });
};

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `sd-${run}`.toLowerCase(), nameBn: "দিন", nameEn: "Days", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `sd-${run}@x.test` } })).id;
  const staff = (nameEn: string, dutyShift: "MORNING" | "DAY" = "MORNING") => db.staff.create({ data: { schoolId: S, nameEn, designation: "Teacher", phone: `0171${Math.floor(Math.random() * 1e7)}`.slice(0, 11), dutyShift } }).then((s) => s.id);
  id.early = await staff("Anna Early");
  id.day = await staff("Bilal Day", "DAY");
  id.none = await staff("Chad None");
  device = (await db.attendanceDevice.create({ data: { schoolId: S, serial: `SD${run}`, name: "গেট" } })).id;
  await ensureIdentities(sdb(), S);
});

afterAll(async () => {
  const where = { schoolId: S };
  for (const m of ["staffAttendance", "attendancePunch", "attendanceIdentity", "attendanceDevice", "timeAttendanceSetting", "staff", "auditLog", "user"] as const) {
    await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  }
  await db.school.delete({ where: { id: S } });
});

describe("staff days from punches (T23.5)", () => {
  it("while the day lasts: who punched, nobody absent yet", async () => {
    await punch("early", "07:55");
    await punch("early", "07:56");
    await punch("early", "06:00", "CARD"); // staff may use finger or face only (the default)
    await punch("early", "13:10");
    await punch("day", "12:52"); // day shift starts 12:30, 10 minutes' grace
    expect(await computeStaffDays(sdb(), S, DAY, DAY)).toBe(2);
    expect(await rowOf("early")).toMatchObject({ status: "PRESENT", source: "MACHINE", lateMinutes: 0, workedMinutes: 315, rejected: 1, outAt: new Date(`${DAY}T13:10:00+06:00`) });
    expect(await rowOf("day")).toMatchObject({ status: "LATE", lateMinutes: 22, outAt: null });
    expect(await rowOf("none")).toBeNull();
  });

  it("the day over: no punch = absent; counted again changes nothing", async () => {
    expect(await computeStaffDays(sdb(), S, DAY, NEXT)).toBe(1);
    expect(await rowOf("none")).toMatchObject({ status: "ABSENT", source: "MACHINE" });
    expect(await computeStaffDays(sdb(), S, DAY, NEXT)).toBe(0);
  });

  it("the machines didn't work that day: nobody absent", async () => {
    expect(await computeStaffDays(sdb(), S, "2026-11-01", NEXT)).toBe(0);
  });

  it("a correction keeps its reason, is logged and never overwritten; can be taken back", async () => {
    expect(await correctStaffDay(sdb(), S, { staffId: id.none, date: DAY, status: "PRESENT", inTime: "08:00", outTime: "", reason: "" }, admin, NEXT)).toEqual({ ok: false, errors: { reason: "reason" } });
    expect(await correctStaffDay(sdb(), S, { staffId: id.none, date: DAY, status: "PRESENT", inTime: "08:20", outTime: "13:00", reason: "Machine was busy, signed the book" }, admin, NEXT)).toEqual({ ok: true });
    expect(await rowOf("none")).toMatchObject({ status: "PRESENT", source: "MANUAL", lateMinutes: 20, workedMinutes: 280, note: "Machine was busy, signed the book" });
    expect(await computeStaffDays(sdb(), S, DAY, NEXT)).toBe(0);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "StaffAttendance" }, orderBy: { id: "desc" } });
    expect(log.after).toMatchObject({ status: "PRESENT", in: "08:20", out: "13:00", reason: "Machine was busy, signed the book" });
    expect(await backToMachine(sdb(), S, id.none, DAY, admin, NEXT)).toBe(true);
    expect(await rowOf("none")).toMatchObject({ status: "ABSENT", source: "MACHINE", note: null });
  });

  it("a late upload brings its day back to be counted", async () => {
    const now = new Date(`${NEXT}T10:00:00+06:00`);
    await punch("day", "12:20", "FACE", "2026-10-28");
    expect(await daysToCompute(sdb(), now)).toEqual(["2026-10-28", DAY, NEXT]);
  });

  it("N late days = 1 absent in the month grid", async () => {
    await db.timeAttendanceSetting.create({ data: { schoolId: S, lateToAbsent: 1 } });
    const m = await staffAttendanceMonth(sdb(), "2026-11", NEXT);
    expect(m.lateToAbsent).toBe(1);
    expect(m.staff.find((s) => s.id === id.day)?.lateAbsent).toBe(1);
    expect(m.staff.find((s) => s.id === id.early)?.lateAbsent).toBe(0);
  });
});
