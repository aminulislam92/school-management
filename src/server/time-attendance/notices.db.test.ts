// npm run test:db — time attendance's bell (T23.8): staff of a shift not in yet (once a day per
// shift, only when the machines worked; leave isn't "missing"); a machine gone silent (once per
// silence); last month's late days on the 1st (once). Only the admins hear of it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { ensureIdentities } from "./people";
import { taNotices } from "./notices";

const run = Date.now().toString(36).toUpperCase();
const DAY = "2026-12-01";
let S: number;
let admin: number;
let teacher: number;
let device: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const at = (hhmm: string, ymd = DAY) => new Date(`${ymd}T${hhmm}:00+06:00`);
const bell = () => db.notification.findMany({ where: { schoolId: S }, orderBy: { id: "asc" }, select: { userId: true, kind: true, params: true } });

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `tn-${run}`.toLowerCase(), nameBn: "বেল", nameEn: "Bell", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `tn-a-${run}@x.test`, roles: { create: { role: "ADMIN" } } } })).id;
  teacher = (await db.user.create({ data: { schoolId: S, email: `tn-t-${run}@x.test`, roles: { create: { role: "TEACHER" } } } })).id;
  const staff = (nameEn: string, dutyShift: "MORNING" | "DAY" = "MORNING") => db.staff.create({ data: { schoolId: S, nameEn, designation: "Teacher", phone: `0171${Math.floor(Math.random() * 1e7)}`.slice(0, 11), dutyShift } }).then((s) => s.id);
  id.anna = await staff("Anna");
  id.bilal = await staff("Bilal");
  id.day = await staff("Dina", "DAY");
  await ensureIdentities(sdb(), S);
  device = (await db.attendanceDevice.create({ data: { schoolId: S, serial: `TN${run}`, name: "গেট", lastSeenAt: at("09:00") } })).id;
  await db.staffAttendance.create({ data: { schoolId: S, staffId: id.anna, date: dateOnly(DAY), status: "PRESENT", source: "MACHINE", inAt: at("07:55") } });
  await db.staffAttendance.createMany({ data: [
    { schoolId: S, staffId: id.anna, date: dateOnly("2026-11-10"), status: "LATE", source: "MACHINE" },
    { schoolId: S, staffId: id.anna, date: dateOnly("2026-11-11"), status: "LATE", source: "MACHINE" },
    { schoolId: S, staffId: id.bilal, date: dateOnly("2026-11-11"), status: "LATE", source: "MACHINE" },
  ] });
  await db.timeAttendanceSetting.create({ data: { schoolId: S, lateToAbsent: 2 } });
});

afterAll(async () => {
  const where = { schoolId: S };
  for (const m of ["notification", "staffAttendance", "attendanceIdentity", "attendanceDevice", "timeAttendanceSetting", "staff"] as const) {
    await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  }
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("time attendance's bell (T23.8)", () => {
  it("before 8:40 nobody is missing yet; the month's late summary goes on the 1st", async () => {
    expect(await taNotices(sdb(), S, at("08:30"))).toEqual({ missing: 0, offline: 0, late: 1 });
    expect((await bell()).map((b) => [b.userId, b.kind, b.params])).toEqual([[admin, "ta.lateSummary", { month: "2026-11", staff: 2, days: 3, cut: 1 }]]);
  });

  it("8:40: the morning shift's missing (not the day shift's); once; the machine gone silent, once", async () => {
    expect(await taNotices(sdb(), S, at("09:45"))).toEqual({ missing: 1, offline: 1, late: 0 });
    expect(await taNotices(sdb(), S, at("09:50"))).toEqual({ missing: 0, offline: 0, late: 0 });
    const b = (await bell()).slice(1);
    expect(b.map((x) => [x.userId, x.kind])).toEqual([[admin, "ta.staffMissing"], [admin, "ta.deviceOffline"]]);
    expect(b[0].params).toMatchObject({ n: 1, names: "Bilal", shift: "MORNING" });
    // the machine back and silent again: a new silence, told again
    await db.attendanceDevice.update({ where: { id: device }, data: { lastSeenAt: at("10:30") } });
    expect((await taNotices(sdb(), S, at("11:05"))).offline).toBe(1);
  });

  it("no machine worked today: nobody is called missing", async () => {
    await db.notification.deleteMany({ where: { schoolId: S } });
    await db.staffAttendance.deleteMany({ where: { schoolId: S, date: dateOnly(DAY) } });
    expect((await taNotices(sdb(), S, at("14:00"))).missing).toBe(0);
    expect(teacher).toBeGreaterThan(0);
  });
});
