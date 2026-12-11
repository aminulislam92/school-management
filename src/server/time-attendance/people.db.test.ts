// npm run test:db — who is who on the machines (T23.3): PINs given once; each machine gets the
// people it is for, only the changes; someone who left is taken off; a card tapped on a machine
// comes back (another person's card never moves); enrolled fingers/faces; cards one by one and as
// a list (swapping two people's cards works); punches of unknown PINs.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { applyMachineRecords, ensureIdentities, importCards, listPeople, resendAll, setCard, syncDevice, unmatchedPunches } from "./people";

const run = Date.now().toString(36).toUpperCase();
let S: number;
let all: number;
let staffOnly: number;
let admin: number;
const sdb = () => forSchool(S);
const id: Record<string, number> = {};
const pinOf = async (k: string) => (await db.attendanceIdentity.findFirstOrThrow({ where: k.startsWith("st") ? { studentId: id[k] } : { staffId: id[k] } })).pin;
const commands = (deviceId: number) => db.deviceCommand.findMany({ where: { deviceId }, orderBy: { id: "asc" }, select: { command: true } }).then((r) => r.map((c) => c.command));

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `pp-${run}`.toLowerCase(), nameBn: "পিপল", nameEn: "People", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `pp-${run}@x.test` } })).id;
  const staff = (nameEn: string, isActive = true) => db.staff.create({ data: { schoolId: S, nameEn, designation: "Teacher", phone: `0171${Math.floor(Math.random() * 1e7)}`.slice(0, 11), isActive } }).then((s) => s.id);
  id.sf1 = await staff("Karim Uddin");
  id.sf2 = await staff("Office Assistant");
  id.sf3 = await staff("Gone Away", false);
  const student = (code: string, nameEn: string, status: "ACTIVE" | "LEFT" = "ACTIVE") =>
    db.student.create({ data: { schoolId: S, studentCode: `${code}-${run}`, nameBn: nameEn, nameEn, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01"), status } }).then((s) => s.id);
  id.st1 = await student("A", "Rahim Ahmed");
  id.st2 = await student("B", "Sumi Akter");
  id.st3 = await student("C", "Left Before", "LEFT");
  const session = await db.academicSession.create({ data: { schoolId: S, name: "2026", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31"), isCurrent: true } });
  const cls = await db.schoolClass.create({ data: { schoolId: S, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 9 } });
  const sec = await db.section.create({ data: { schoolId: S, classId: cls.id, name: "A" } });
  await db.enrollment.create({ data: { schoolId: S, studentId: id.st1, sessionId: session.id, classId: cls.id, sectionId: sec.id, roll: 1 } });
  all = (await db.attendanceDevice.create({ data: { schoolId: S, serial: `PA${run}`, name: "গেট" } })).id;
  staffOnly = (await db.attendanceDevice.create({ data: { schoolId: S, serial: `PS${run}`, name: "অফিস", audience: "STAFF" } })).id;
});

afterAll(async () => {
  const where = { schoolId: S };
  for (const m of ["deviceCommand", "deviceUser", "attendancePunch", "attendanceIdentity", "attendanceDevice", "enrollment", "section", "schoolClass", "academicSession", "student", "staff", "auditLog", "user"] as const) {
    await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  }
  await db.school.delete({ where: { id: S } });
});

describe("people on the machines (T23.3)", () => {
  it("PINs once: staff from 10001, students from 200001; nobody who left", async () => {
    expect(await ensureIdentities(sdb(), S)).toBe(4);
    expect(await ensureIdentities(sdb(), S)).toBe(0);
    expect([await pinOf("sf1"), await pinOf("sf2"), await pinOf("st1"), await pinOf("st2")]).toEqual([10001, 10002, 200001, 200002]);
    expect(await db.attendanceIdentity.count({ where: { schoolId: S, OR: [{ staffId: id.sf3 }, { studentId: id.st3 }] } })).toBe(0);
  });

  it("each machine its people, only the changes; someone who left taken off", async () => {
    expect(await syncDevice(sdb(), S, all)).toEqual({ put: 4, removed: 0, templates: 0 });
    expect(await syncDevice(sdb(), S, staffOnly)).toEqual({ put: 2, removed: 0, templates: 0 });
    expect(await syncDevice(sdb(), S, all)).toEqual({ put: 0, removed: 0, templates: 0 });
    expect((await commands(staffOnly))[0]).toBe("DATA UPDATE USERINFO PIN=10001\tName=Karim Uddin\tPri=0\tPasswd=\tCard=\tGrp=1");
    await db.student.update({ where: { id: id.st2 }, data: { status: "LEFT" } });
    await db.staff.update({ where: { id: id.sf1 }, data: { nameEn: "Karim Uddin Ahmed" } });
    expect(await syncDevice(sdb(), S, all)).toEqual({ put: 1, removed: 1, templates: 0 });
    expect((await commands(all)).slice(-2)).toEqual(["DATA UPDATE USERINFO PIN=10001\tName=Karim Uddin Ahmed\tPri=0\tPasswd=\tCard=\tGrp=1", "DATA DELETE USERINFO PIN=200002"]);
  });

  it("what a machine reports: a card (not another person's), a finger", async () => {
    expect(await applyMachineRecords(S, all, "USER PIN=200001\tName=Rahim\tCard=55555\nFP PIN=10001\tFID=1\tValid=1\tTMP=x\n")).toBe(2);
    expect(await applyMachineRecords(S, all, "USER PIN=10002\tName=O\tCard=55555\n")).toBe(0); // Rahim's card
    const rahim = await db.attendanceIdentity.findFirstOrThrow({ where: { studentId: id.st1 } });
    expect(rahim.cardNo).toBe("55555");
    expect((await db.attendanceIdentity.findFirstOrThrow({ where: { staffId: id.sf1 } })).hasFinger).toBe(true);
    expect(await syncDevice(sdb(), S, all)).toEqual({ put: 0, removed: 0, templates: 0 }); // that machine has the card already
  });

  it("cards by hand and as a list; swapping two people's cards; unknown PINs; send everything again", async () => {
    const karim = (await db.attendanceIdentity.findFirstOrThrow({ where: { staffId: id.sf1 } })).id;
    expect(await setCard(sdb(), S, karim, "55555", admin)).toEqual({ ok: false, error: "taken" });
    expect(await setCard(sdb(), S, karim, "777", admin)).toEqual({ ok: true });
    expect(await importCards(sdb(), S, [{ line: 2, pin: 999, cardNo: "1" }], admin)).toEqual({ ok: false, lines: [{ line: 2, why: "unknownPin" }] });
    expect(await importCards(sdb(), S, [{ line: 2, pin: 10001, cardNo: "55555" }], admin)).toEqual({ ok: false, lines: [{ line: 2, why: "taken" }] });
    expect(await importCards(sdb(), S, [{ line: 2, pin: 10001, cardNo: "55555" }, { line: 3, pin: 200001, cardNo: "777" }], admin)).toEqual({ ok: true, changed: 2 });
    expect((await db.attendanceIdentity.findFirstOrThrow({ where: { staffId: id.sf1 } })).cardNo).toBe("55555");

    const staffRows = await listPeople(sdb(), { who: "staff", classId: null, sectionId: null, pending: false });
    expect(staffRows.map((r) => [r.pin, r.cardNo, r.hasFinger])).toEqual([[10001, "55555", true], [10002, null, false]]);
    expect((await listPeople(sdb(), { who: "staff", classId: null, sectionId: null, pending: true })).map((r) => r.pin)).toEqual([10002]);
    expect((await listPeople(sdb(), { who: "students", classId: null, sectionId: null, pending: false })).map((r) => [r.pin, r.roll])).toEqual([[200001, 1]]);

    await db.attendancePunch.create({ data: { schoolId: S, deviceId: all, pin: "4242", punchedAt: new Date(), verify: 1 } });
    expect((await unmatchedPunches(sdb())).map((u) => [u.pin, u.count])).toEqual([["4242", 1]]);

    expect(await resendAll(sdb(), S, staffOnly, admin)).toEqual({ put: 2, removed: 0, templates: 0 });
  });
});
