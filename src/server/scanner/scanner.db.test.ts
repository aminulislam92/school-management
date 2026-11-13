// npm run test:db — the mobile scanner: a computer's QR, phones joining, scans arriving resolved.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { endPairing, joinPairing, pairingForPhone, pairingUpdates, phoneSend, removePhone, startPairing } from "./scanner";
import { MAX_PHONES, MAX_SCANS_PER_MINUTE } from "./scan-rules";

const run = Date.now().toString(36);
let S: number;
let other: number;
let user: number;
let stranger: number;
let student: number;
let hidden: number;
let foreign: number;
const sdb = () => forSchool(S);
const all = async () => true;
const t0 = new Date("2026-11-13T10:00:00Z");
const at = (s: number) => new Date(t0.getTime() + s * 1000);

beforeAll(async () => {
  const school = (code: string) => db.school.create({ data: { code, nameBn: "স্ক্যান স্কুল", nameEn: "Scan School", levels: ["SECONDARY"] } }).then((x) => x.id);
  S = await school(`scn-${run}`);
  other = await school(`scn2-${run}`);
  user = (await db.user.create({ data: { schoolId: S, email: `scn-${run}@x.test` } })).id;
  stranger = (await db.user.create({ data: { schoolId: S, email: `scn2-${run}@x.test` } })).id;
  const kid = (schoolId: number, studentCode: string, nameBn: string) =>
    db.student.create({ data: { schoolId, studentCode, nameBn, nameEn: nameBn, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } }).then((x) => x.id);
  student = await kid(S, "2026-0001", "রহিম");
  hidden = await kid(S, "2026-0002", "করিম");
  foreign = await kid(other, "2026-0003", "অন্য");
});

afterAll(async () => {
  await db.scanPairing.deleteMany({ where: { schoolId: { in: [S, other] } } });
  await db.auditLog.deleteMany({ where: { schoolId: { in: [S, other] } } });
  await db.student.deleteMany({ where: { schoolId: { in: [S, other] } } });
  await db.user.deleteMany({ where: { schoolId: S } });
  await db.school.deleteMany({ where: { id: { in: [S, other] } } });
  await db.$disconnect();
});

describe("mobile scanner", () => {
  it("a QR, a phone joins, its scans arrive resolved to students this user may open", async () => {
    const p = await startPairing(sdb(), S, user, t0);
    expect(p.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await db.scanPairing.count({ where: { tokenHash: p.token } })).toBe(0); // only the hash is kept
    expect(await pairingForPhone(p.token, at(1))).toMatchObject({ school: { nameBn: "স্ক্যান স্কুল" } });

    const phone = await joinPairing(p.token, "Android · Chrome", at(2));
    if (!phone.ok) throw new Error("join");
    expect(await phoneSend(phone.key, undefined, at(3))).toEqual({ ok: true }); // "still here"
    expect(await phoneSend(phone.key, "2026-1", at(4))).toEqual({ ok: true });
    expect(await phoneSend(phone.key, "2026-1", at(5))).toEqual({ ok: true, repeated: true }); // the camera saw it twice
    expect(await phoneSend(phone.key, `https://x.test/admin/students/${hidden}`, at(6))).toEqual({ ok: true });
    expect(await phoneSend(phone.key, `https://x.test/admin/students/${foreign}`, at(7))).toEqual({ ok: true });
    expect(await phoneSend(phone.key, "   ", at(8))).toEqual({ ok: false, error: "code" });

    const canOpen = async (id: number) => id !== hidden; // e.g. a teacher: not their section
    const u = await pairingUpdates(sdb(), p.id, user, 0, canOpen, at(9));
    expect(u?.scans.map((s) => [s.code, s.student?.code ?? null, s.phone])).toEqual([
      ["2026-1", "2026-0001", "Android · Chrome"],
      [`https://x.test/admin/students/${hidden}`, null, "Android · Chrome"],
      [`https://x.test/admin/students/${foreign}`, null, "Android · Chrome"], // another school's student
    ]);
    expect(u?.scans[0].student).toEqual({ id: student, code: "2026-0001", name: "রহিম" });
    expect(u?.phones).toEqual([{ id: expect.any(Number), name: "Android · Chrome", online: true }]);
    // only newer ones the next time; nobody else's pairing
    expect((await pairingUpdates(sdb(), p.id, user, u!.scans[2].id, all, at(10)))?.scans).toEqual([]);
    expect(await pairingUpdates(sdb(), p.id, stranger, 0, all, at(10))).toBeNull();
    expect(await pairingUpdates(forSchool(other), p.id, user, 0, all, at(10))).toBeNull();
  });

  it("limits: phones per computer, scans per minute; a wrong secret gets nothing", async () => {
    const p = await startPairing(sdb(), S, user, t0);
    const keys: string[] = [];
    for (let i = 0; i < MAX_PHONES; i++) {
      const j = await joinPairing(p.token, `P${i}`, at(1));
      if (j.ok) keys.push(j.key);
    }
    expect(keys).toHaveLength(MAX_PHONES);
    expect(await joinPairing(p.token, "one more", at(2))).toEqual({ ok: false, error: "full" });
    for (let i = 0; i < MAX_SCANS_PER_MINUTE; i++) await phoneSend(keys[0], `C${i}`, at(3));
    expect(await phoneSend(keys[0], "too many", at(4))).toEqual({ ok: false, error: "tooMany" });
    expect(await phoneSend(keys[0], "later", at(70))).toEqual({ ok: true });
    expect(await joinPairing("x".repeat(43), "n", at(5))).toEqual({ ok: false, error: "expired" });
    expect(await phoneSend("not-a-key", "2026-0001", at(5))).toEqual({ ok: false, error: "gone" });
  });

  it("removing a phone or stopping the scanner stops the phones; the QR expires after 12 hours", async () => {
    const p = await startPairing(sdb(), S, user, t0);
    const a = await joinPairing(p.token, "A", at(1));
    const b = await joinPairing(p.token, "B", at(1));
    if (!a.ok || !b.ok) throw new Error("join");
    const phoneA = await db.scanPhone.findFirstOrThrow({ where: { pairingId: p.id, name: "A" } });
    expect(await removePhone(sdb(), p.id, phoneA.id, stranger, at(2))).toBe(false); // not theirs
    expect(await removePhone(sdb(), p.id, phoneA.id, user, at(2))).toBe(true);
    expect(await phoneSend(a.key, "2026-0001", at(3))).toEqual({ ok: false, error: "gone" });
    expect(await phoneSend(b.key, "2026-0001", at(3))).toEqual({ ok: true });
    expect(await endPairing(sdb(), p.id, user, at(4))).toBe(true);
    expect(await phoneSend(b.key, "2026-0001", at(5))).toEqual({ ok: false, error: "gone" });
    expect(await pairingForPhone(p.token, at(5))).toBeNull();

    const q = await startPairing(sdb(), S, user, t0);
    expect(await joinPairing(q.token, "late", at(12 * 3600 + 1))).toEqual({ ok: false, error: "expired" });
    const log = await db.auditLog.findMany({ where: { schoolId: S, OR: [{ entity: "ScanPairing", entityId: String(p.id) }, { entity: "ScanPhone", entityId: String(phoneA.id) }] }, select: { action: true } });
    expect(log.map((l) => l.action).sort()).toEqual(["CREATE", "END", "JOIN", "REMOVE"]);
  });
});
