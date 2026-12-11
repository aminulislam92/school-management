// npm run test:db — fingers and faces between a school's machines (T23.4): a template from one
// machine kept sealed and sent, unchanged, to the others (not back to where it came from); a
// re-enrolment goes round again; someone who left: theirs gone; the sync off: all gone; the
// template never in the audit log; a PIN that is nobody's ignored.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { DEFAULT_TA } from "./ta-rules";
import { saveTaSettings } from "./ta-settings";
import { storeTemplates } from "./bio-sync";
import { ensureIdentities, syncDevice, syncSchool } from "./people";

const run = Date.now().toString(36).toUpperCase();
let S: number;
let A: number;
let B: number;
let staff: number;
let admin: number;
const sdb = () => forSchool(S);
const lastCommand = (deviceId: number) => db.deviceCommand.findFirstOrThrow({ where: { deviceId }, orderBy: { id: "desc" } }).then((c) => c.command);
const FP = (tmp: string) => `FP PIN=10001\tFID=6\tSize=10\tValid=1\tTMP=${tmp}`;

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `bs-${run}`.toLowerCase(), nameBn: "বায়ো", nameEn: "Bio", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `bs-${run}@x.test` } })).id;
  staff = (await db.staff.create({ data: { schoolId: S, nameEn: "Karim", designation: "Teacher", phone: "01711000555" } })).id;
  A = (await db.attendanceDevice.create({ data: { schoolId: S, serial: `BA${run}`, name: "গেট" } })).id;
  B = (await db.attendanceDevice.create({ data: { schoolId: S, serial: `BB${run}`, name: "অফিস" } })).id;
  await ensureIdentities(sdb(), S);
  await syncDevice(sdb(), S, A);
  await syncDevice(sdb(), S, B);
});

afterAll(async () => {
  const where = { schoolId: S };
  for (const m of ["deviceTemplate", "biometricTemplate", "deviceCommand", "deviceUser", "attendanceIdentity", "attendanceDevice", "timeAttendanceSetting", "staff", "auditLog", "user"] as const) {
    await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  }
  await db.school.delete({ where: { id: S } });
});

describe("templates between machines (T23.4)", () => {
  it("kept sealed; sent unchanged to the other machine only; once", async () => {
    expect(await storeTemplates(S, A, `${FP("QUFB")}\nFP PIN=4242\tFID=1\tTMP=WFla\n`)).toBe(1); // 4242 is nobody's
    expect(await storeTemplates(S, A, FP("QUFB"))).toBe(0); // the same again
    const t = await db.biometricTemplate.findFirstOrThrow({ where: { schoolId: S } });
    expect(t.sealed).not.toContain("QUFB");
    expect(await syncDevice(sdb(), S, B)).toEqual({ put: 0, removed: 0, templates: 1 });
    expect(await lastCommand(B)).toBe("DATA UPDATE FINGERTMP PIN=10001\tFID=6\tSize=10\tValid=1\tTMP=QUFB");
    expect(await syncDevice(sdb(), S, A)).toEqual({ put: 0, removed: 0, templates: 0 }); // where it came from
    expect(await syncDevice(sdb(), S, B)).toEqual({ put: 0, removed: 0, templates: 0 }); // once
  });

  it("enrolled again on the other machine: goes round the other way", async () => {
    expect(await storeTemplates(S, B, FP("QkJC"))).toBe(1);
    expect(await syncDevice(sdb(), S, A)).toEqual({ put: 0, removed: 0, templates: 1 });
    expect(await lastCommand(A)).toContain("TMP=QkJC");
    expect(await syncDevice(sdb(), S, B)).toEqual({ put: 0, removed: 0, templates: 0 });
  });

  it("the sync off: every template gone, only the count logged; nothing kept from then on", async () => {
    await saveTaSettings(sdb(), S, { ...DEFAULT_TA, bioSync: false }, admin);
    expect(await db.biometricTemplate.count({ where: { schoolId: S } })).toBe(0);
    expect(await storeTemplates(S, A, FP("Q0ND"))).toBe(0);
    const logs = JSON.stringify(await db.auditLog.findMany({ where: { schoolId: S } }));
    expect(logs).toContain("\"templates\":1");
    expect(logs).not.toMatch(/QUFB|QkJC/);
  });

  it("someone who left: their templates go", async () => {
    await saveTaSettings(sdb(), S, { ...DEFAULT_TA, bioSync: true }, admin);
    expect(await storeTemplates(S, A, FP("RERE"))).toBe(1);
    await db.staff.update({ where: { id: staff }, data: { isActive: false } });
    await syncSchool(S);
    expect(await db.biometricTemplate.count({ where: { schoolId: S } })).toBe(0);
  });
});
