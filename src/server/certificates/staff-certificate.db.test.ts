// npm run test:db — a staff member's experience and service certificates (T13.6): the details
// come from the profile; a service certificate only while working; someone who left needs the
// last working day; no joining date, no certificate; only this school's staff.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { issueStaffCertificate, staffCertificateStart } from "./staff-certificate";
import { StaffCertificateInput } from "./staff-certificate-schema";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let working: number;
let left: number;
let noJoin: number;
const sdb = () => forSchool(S);
const now = new Date("2026-06-10T06:00:00Z");
const input = (o: Record<string, string>) => StaffCertificateInput.parse(o);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `sc-${run}`, nameBn: "সনদ স্কুল", nameEn: "SC School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `sc2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `sc-${run}@x.test` } })).id;
  const base = { schoolId: S }; // a phone is one per school
  working = (await db.staff.create({ data: { ...base, phone: "01700000001", nameBn: "মো. করিম", nameEn: "Md. Karim", designation: "সহকারী শিক্ষক", fatherName: "আব্দুল জব্বার", joiningDate: new Date("2015-01-01"), employmentType: "PERMANENT", mpo: true, indexNo: "N123456" } })).id;
  left = (await db.staff.create({ data: { ...base, phone: "01700000002", nameEn: "Rina Akter", designation: "অফিস সহকারী", category: "STAFF", joiningDate: new Date("2018-03-15"), isActive: false, indexNo: "X1" } })).id;
  noJoin = (await db.staff.create({ data: { ...base, phone: "01700000003", nameEn: "No Join", designation: "শিক্ষক" } })).id;
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.certificate.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.user.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
});

describe("staff certificates (T13.6)", () => {
  it("working: a service certificate and an experience certificate to today, from the profile", async () => {
    const r = await issueStaffCertificate(sdb(), S, working, input({ kind: "STAFF_SERVICE", purpose: "ব্যাংক ঋণ" }), actor, now);
    expect(r).toMatchObject({ ok: true, number: "SRV/2026/0001" });
    const e = await issueStaffCertificate(sdb(), S, working, input({ kind: "STAFF_EXPERIENCE", until: "2020-01-01" }), actor, now); // a last day is ignored while working
    expect(e).toMatchObject({ ok: true, number: "EXP/2026/0001" });
    const c = await db.certificate.findUniqueOrThrow({ where: { id: e.ok ? e.id : 0 } });
    expect(c).toMatchObject({ staffId: working, studentId: null, name: "মো. করিম" });
    expect(c.data).toMatchObject({ nameEn: "Md. Karim", fatherName: "আব্দুল জব্বার", designation: "সহকারী শিক্ষক", employmentType: "PERMANENT", indexNo: "N123456", joiningDate: "2015-01-01", until: null, working: true, years: 11, months: 5 });
    expect((await staffCertificateStart(sdb(), working))?.certificates.map((x) => x.number)).toEqual(["EXP/2026/0001", "SRV/2026/0001"]);
  });

  it("left: no service certificate; the experience needs a sensible last day; no index without MPO", async () => {
    expect(await issueStaffCertificate(sdb(), S, left, input({ kind: "STAFF_SERVICE" }), actor, now)).toEqual({ ok: false, error: "notWorking" });
    expect(await issueStaffCertificate(sdb(), S, left, input({ kind: "STAFF_EXPERIENCE" }), actor, now)).toEqual({ ok: false, error: "untilNeeded" });
    expect(await issueStaffCertificate(sdb(), S, left, input({ kind: "STAFF_EXPERIENCE", until: "2018-01-01" }), actor, now)).toEqual({ ok: false, error: "until" });
    expect(await issueStaffCertificate(sdb(), S, left, input({ kind: "STAFF_EXPERIENCE", until: "2026-07-01" }), actor, now)).toEqual({ ok: false, error: "until" });
    const r = await issueStaffCertificate(sdb(), S, left, input({ kind: "STAFF_EXPERIENCE", until: "2025-12-31" }), actor, now);
    expect(r).toMatchObject({ ok: true, number: "EXP/2026/0002" });
    const c = await db.certificate.findUniqueOrThrow({ where: { id: r.ok ? r.id : 0 } });
    expect(c.name).toBe("Rina Akter");
    expect(c.data).toMatchObject({ until: "2025-12-31", working: false, years: 7, months: 9, indexNo: null, mainSubject: null, teacher: false });
  });

  it("no joining date; another school's staff isn't found", async () => {
    expect(await issueStaffCertificate(sdb(), S, noJoin, input({ kind: "STAFF_SERVICE" }), actor, now)).toEqual({ ok: false, error: "noJoining" });
    expect(await staffCertificateStart(forSchool(other), working)).toBeNull();
    expect(await issueStaffCertificate(forSchool(other), other, working, input({ kind: "STAFF_SERVICE" }), actor, now)).toEqual({ ok: false, error: "notFound" });
  });
});
