// npm run test:db — a ZKTeco machine calling us (T23.2), played by the test: only a registered,
// switched-on machine of an open school with the module is heard (it is seen either way); punches
// kept once; the stamp moves on; commands handed out, answered, handed out again when unanswered;
// the admin's machines: a serial belongs to one school, none in a demo school.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { commandResults, hear, hello, nextCommands, RESEND_MS, upload } from "./adms-server";
import { parseDeviceForm, saveDevice } from "./devices";

const run = Date.now().toString(36).toUpperCase();
const NOW = new Date("2026-12-11T02:00:00Z");
let A: number; // open, the module (no subscription = every module)
let M: number; // a plan without the module
let D: number; // demo
let admin: number;
let planId: number;
const sn = (x: string) => `T${run}${x}`;

beforeAll(async () => {
  const school = (code: string, extra = {}) => db.school.create({ data: { code: code.toLowerCase(), nameBn: code, nameEn: code, levels: [], ...extra } }).then((s) => s.id);
  A = await school(`ad-${run}`);
  M = await school(`am-${run}`);
  D = await school(`dd-${run}`, { isDemo: true });
  admin = (await db.user.create({ data: { schoolId: A, email: `ad-${run}@x.test` } })).id;
  planId = (await db.plan.create({ data: { name: `No TA ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: ["attendance"] } })).id;
  await db.subscription.create({ data: { schoolId: M, planId, startsAt: new Date("2026-01-01"), endsAt: new Date("2027-12-31"), status: "ACTIVE" } });
  await db.attendanceDevice.create({ data: { schoolId: A, serial: sn("A1"), name: "মূল গেট" } });
  await db.attendanceDevice.create({ data: { schoolId: A, serial: sn("A2"), name: "অফিস", isActive: false } });
  await db.attendanceDevice.create({ data: { schoolId: M, serial: sn("M1"), name: "গেট" } });
  await db.attendanceDevice.create({ data: { schoolId: D, serial: sn("D1"), name: "ডেমো" } });
});

afterAll(async () => {
  const where = { schoolId: { in: [A, M, D] } };
  await db.deviceCommand.deleteMany({ where });
  await db.attendancePunch.deleteMany({ where });
  await db.attendanceDevice.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.subscription.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.plan.deleteMany({ where: { id: planId } });
  await db.school.deleteMany({ where: { id: { in: [A, M, D] } } });
});

const machine = async (serial: string) => {
  const h = await hear(serial, "203.0.113.7", NOW);
  if (!h.ok) throw new Error(h.why);
  return h.device;
};

describe("a ZKTeco machine calling (T23.2)", () => {
  it("only a registered, switched-on machine of an open school with the module; seen either way", async () => {
    expect(await hear("NOPE123", null, NOW)).toEqual({ ok: false, why: "unknown" });
    expect(await hear(null, null, NOW)).toEqual({ ok: false, why: "unknown" });
    expect(await hear(sn("A2"), null, NOW)).toEqual({ ok: false, why: "off" });
    expect(await hear(sn("M1"), null, NOW)).toEqual({ ok: false, why: "module" });
    expect(await hear(sn("D1"), null, NOW)).toEqual({ ok: false, why: "school" });
    expect((await db.attendanceDevice.findUniqueOrThrow({ where: { serial: sn("A2") } })).lastSeenAt).toEqual(NOW);
    const m = await machine(sn("A1").toLowerCase()); // the serial as the machine may send it
    expect((await hello(m)).split("\n")[0]).toBe(`GET OPTION FROM: ${sn("A1")}`);
    expect((await db.attendanceDevice.findUniqueOrThrow({ where: { serial: sn("A1") } })).lastIp).toBe("203.0.113.7");
  });

  it("punches: kept once, the bad line skipped, the stamp moves on", async () => {
    const m = await machine(sn("A1"));
    const body = "20001\t2026-12-11 07:52:10\t0\t15\n10002\t2026-12-11 07:58:00\t0\t1\nnonsense\n";
    expect(await upload(m, "ATTLOG", "9001", body)).toEqual({ text: "OK: 3", saved: 2 });
    expect(await upload(m, "ATTLOG", "9002", body)).toEqual({ text: "OK: 3", saved: 0 }); // sent again
    const rows = await db.attendancePunch.findMany({ where: { schoolId: A }, orderBy: { punchedAt: "asc" } });
    expect(rows.map((r) => [r.pin, r.punchedAt.toISOString(), r.method])).toEqual([
      ["20001", "2026-12-11T01:52:10.000Z", "FACE"],
      ["10002", "2026-12-11T01:58:00.000Z", "FINGER"],
    ]);
    expect(await hello(await machine(sn("A1")))).toContain("ATTLOGStamp=9002");
    expect(await upload(m, "OPERLOG", "77", "USER PIN=1\tName=A")).toEqual({ text: "OK: 1", saved: 0 });
    expect(await hello(await machine(sn("A1")))).toContain("OPERLOGStamp=77");
  });

  it("commands: handed out a few at a time, answered (only its own), handed out again when unanswered", async () => {
    const m = await machine(sn("A1"));
    const other = (await db.attendanceDevice.findUniqueOrThrow({ where: { serial: sn("M1") } })).id;
    const c1 = await db.deviceCommand.create({ data: { schoolId: A, deviceId: m.id, command: "INFO" } });
    const c2 = await db.deviceCommand.create({ data: { schoolId: A, deviceId: m.id, command: "CHECK" } });
    const theirs = await db.deviceCommand.create({ data: { schoolId: M, deviceId: other, command: "INFO" } });
    expect(await nextCommands(m, "Ver 8.0,150,98,2031,192.168.1.201", NOW)).toBe(`C:${c1.id}:INFO\nC:${c2.id}:CHECK`);
    expect(await nextCommands(m, null, NOW)).toBe("OK"); // already handed out
    expect((await db.attendanceDevice.findUniqueOrThrow({ where: { id: m.id } })).userCount).toBe(150);
    expect(await commandResults(m, `ID=${c1.id}&Return=0&CMD=INFO\nID=${theirs.id}&Return=0&CMD=INFO`, NOW)).toBe(1);
    expect((await db.deviceCommand.findUniqueOrThrow({ where: { id: theirs.id } })).doneAt).toBeNull();
    const later = new Date(NOW.getTime() + RESEND_MS + 1000);
    expect(await nextCommands(m, null, later)).toBe(`C:${c2.id}:CHECK`); // not answered: again
  });

  it("the admin's machines: the form; a serial belongs to one school; none in a demo school", async () => {
    expect(parseDeviceForm({ serial: " ab-1 ", name: "x", audience: "SOME", isActive: "" })).toEqual({ ok: false, errors: { serial: "serial", name: "name", audience: "audience" } });
    const ok = parseDeviceForm({ serial: "new-" + run, name: "পেছনের গেট", audience: "STUDENTS", isActive: "on" });
    if (!ok.ok) throw new Error("form");
    const r = await saveDevice(forSchool(A), A, null, ok.data, admin);
    expect(r.ok).toBe(true);
    expect(await saveDevice(forSchool(M), M, null, ok.data, admin)).toEqual({ ok: false, errors: { serial: "taken" } });
    expect(await saveDevice(forSchool(D), D, null, { ...ok.data, serial: sn("D9") }, admin)).toEqual({ ok: false, errors: { form: "demo" } });
    expect(await db.auditLog.count({ where: { schoolId: A, entity: "AttendanceDevice" } })).toBe(1);
  });
});
