// npm run test:db — time attendance's settings (T23.1): the defaults until saved; saved and changed
// with only the changes in the audit log; the staff's shifts (only this school's staff).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { DEFAULT_TA } from "./ta-rules";
import { saveStaffShifts, saveTaSettings, staffShifts, taSettings } from "./ta-settings";

const run = Date.now().toString(36);
let S: number;
let O: number;
let admin: number;
let mine: number;
let theirs: number;
const sdb = () => forSchool(S);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `ta-${run}`, nameBn: "টাইম", nameEn: "Time", levels: [] } })).id;
  O = (await db.school.create({ data: { code: `to-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `ta-${run}@x.test` } })).id;
  mine = (await db.staff.create({ data: { schoolId: S, nameBn: "করিম", nameEn: "Karim", designation: "Teacher", phone: "01711000901" } })).id;
  theirs = (await db.staff.create({ data: { schoolId: O, nameEn: "Other", designation: "Teacher", phone: "01711000902" } })).id;
});

afterAll(async () => {
  const where = { schoolId: { in: [S, O] } };
  await db.timeAttendanceSetting.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.school.deleteMany({ where: { id: { in: [S, O] } } });
});

describe("time attendance settings (T23.1)", () => {
  it("the defaults until saved; saved; a change logs only what changed", async () => {
    expect(await taSettings(sdb())).toEqual({ ...DEFAULT_TA, saved: false });
    await saveTaSettings(sdb(), S, { ...DEFAULT_TA, lateToAbsent: 3, smsArrival: true }, admin);
    expect(await taSettings(sdb())).toMatchObject({ lateToAbsent: 3, smsArrival: true, staffMethods: ["FINGER", "FACE"], saved: true });
    await saveTaSettings(sdb(), S, { ...DEFAULT_TA, lateToAbsent: 3, smsArrival: true, graceMinutes: 5, studentMethods: ["CARD"] }, admin);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "TimeAttendanceSetting", action: "UPDATE" } });
    expect(log.before).toEqual({ graceMinutes: 10, studentMethods: "FACE, CARD" });
    expect(log.after).toEqual({ graceMinutes: 5, studentMethods: "CARD" });
    expect(await db.timeAttendanceSetting.count({ where: { schoolId: O } })).toBe(0);
  });

  it("shifts: only the ones that differ, only this school's staff", async () => {
    expect((await staffShifts(sdb())).map((s) => s.dutyShift)).toEqual(["MORNING"]);
    expect(await saveStaffShifts(sdb(), S, new Map([[mine, "DAY"], [theirs, "DAY"]]), admin)).toBe(1);
    expect((await db.staff.findUniqueOrThrow({ where: { id: mine } })).dutyShift).toBe("DAY");
    expect((await db.staff.findUniqueOrThrow({ where: { id: theirs } })).dutyShift).toBe("MORNING");
    expect(await saveStaffShifts(sdb(), S, new Map([[mine, "DAY"]]), admin)).toBe(0);
    expect((await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "StaffShift" } })).after).toEqual({ "করিম": "DAY" });
  });
});
