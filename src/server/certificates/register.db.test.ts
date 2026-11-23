// npm run test:db — the certificate register (T13.1): numbered per kind and year (even when two
// are given at once), only this school's people, prints counted, cancelled with a reason (never
// deleted), searched, and the public code signed per school.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { parseRegisterParams } from "./certificate-schema";
import { cancelCertificate, certificateCode, certificateIdFromCode, getCertificate, issueCertificate, listCertificates, recordPrint, verifyCertificate } from "./register";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const NOV = new Date("2026-11-21T06:00:00Z");
const JAN = new Date("2027-01-02T06:00:00Z");

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `cert-${run}`, nameBn: "সনদ স্কুল", nameEn: "Cert School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `cert2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `cert-${run}@x.test` } })).id;
  const student = (schoolId: number, code: string) =>
    db.student.create({ data: { schoolId, studentCode: code, nameBn: "রাকিব হাসান", nameEn: "Rakib Hasan", dateOfBirth: new Date("2010-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2020-01-01") } });
  id.student = (await student(S, `2026-${run.slice(-4)}`)).id;
  id.otherStudent = (await student(other, `2026-${run.slice(-4)}`)).id;
  id.staff = (await db.staff.create({ data: { schoolId: S, nameEn: "Rahima Khatun", designation: "সহকারী শিক্ষক", phone: "01711000301" } })).id;
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.certificate.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.user.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
});

describe("certificate register (T13.1)", () => {
  it("numbers per kind and year; the right person only; two at once never get one number", async () => {
    const tc = (now = NOV) => issueCertificate(sdb(), S, { kind: "TC", studentId: id.student, name: "রাকিব হাসান", data: { class: "দশম" } }, actor, now);
    const a = await tc();
    const b = await tc();
    const sc = await issueCertificate(sdb(), S, { kind: "STUDYING", studentId: id.student, name: "রাকিব হাসান", data: {} }, actor, NOV);
    const next = await tc(JAN);
    expect([a, b, sc, next].map((r) => r.ok && r.number)).toEqual(["TC/2026/0001", "TC/2026/0002", "SC/2026/0001", "TC/2027/0001"]);
    const many = await Promise.all(Array.from({ length: 8 }, () => issueCertificate(sdb(), S, { kind: "CHARACTER", studentId: id.student, name: "x", data: {} }, actor, NOV)));
    expect(many.map((r) => (r.ok ? r.number : "")).sort()).toEqual(Array.from({ length: 8 }, (_, i) => `CC/2026/${String(i + 1).padStart(4, "0")}`));

    // a staff kind needs a staff member; another school's student isn't found
    expect(await issueCertificate(sdb(), S, { kind: "STAFF_EXPERIENCE", studentId: id.student, name: "x", data: {} }, actor)).toEqual({ ok: false, error: "wrongPerson" });
    expect(await issueCertificate(sdb(), S, { kind: "TC", studentId: id.otherStudent, name: "x", data: {} }, actor)).toEqual({ ok: false, error: "notFound" });
    const exp = await issueCertificate(sdb(), S, { kind: "STAFF_EXPERIENCE", staffId: id.staff, name: "Rahima Khatun", data: { designation: "সহকারী শিক্ষক" } }, actor, NOV);
    expect(exp.ok && exp.number).toBe("EXP/2026/0001");
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "Certificate", action: "CREATE" } })).toBe(13);
  });

  it("prints counted (the second is a duplicate); what it said is kept", async () => {
    const r = await issueCertificate(sdb(), S, { kind: "TESTIMONIAL", studentId: id.student, name: "রাকিব হাসান", data: { gpa: "5.00", roll: 123456 } }, actor, NOV);
    if (!r.ok) throw new Error("issue");
    expect(await recordPrint(sdb(), S, r.id, actor)).toEqual({ duplicate: false, cancelled: false });
    expect(await recordPrint(sdb(), S, r.id, actor)).toEqual({ duplicate: true, cancelled: false });
    expect(await recordPrint(forSchool(other), other, r.id, actor)).toBeNull();
    const c = await getCertificate(sdb(), S, r.id);
    expect([c?.printCount, c?.data, c?.code]).toEqual([2, { gpa: "5.00", roll: 123456 }, r.code]);
    expect(await getCertificate(forSchool(other), other, r.id)).toBeNull();
  });

  it("cancelled with a reason, never deleted; the public check says so", async () => {
    const r = await issueCertificate(sdb(), S, { kind: "STUDYING", studentId: id.student, name: "রাকিব হাসান", data: {} }, actor, NOV);
    if (!r.ok) throw new Error("issue");
    expect(await verifyCertificate(sdb(), S, r.code)).toMatchObject({ number: r.number, status: "ISSUED", name: "রাকিব হাসান" });
    expect(await cancelCertificate(sdb(), S, r.id, " ভুল ", actor)).toEqual({ ok: false, error: "reason" });
    expect(await cancelCertificate(forSchool(other), other, r.id, "ভুল নাম", actor)).toEqual({ ok: false, error: "notFound" });
    expect(await cancelCertificate(sdb(), S, r.id, "  নামের   বানান ভুল ", actor)).toEqual({ ok: true });
    expect(await cancelCertificate(sdb(), S, r.id, "আবার", actor)).toEqual({ ok: false, error: "cancelled" });
    const row = await db.certificate.findUniqueOrThrow({ where: { id: r.id } });
    expect([row.status, row.cancelReason, row.cancelledById]).toEqual(["CANCELLED", "নামের বানান ভুল", actor]);
    expect(await verifyCertificate(sdb(), S, r.code)).toMatchObject({ status: "CANCELLED" });
    expect(await recordPrint(sdb(), S, r.id, actor)).toMatchObject({ cancelled: true });
  });

  it("the code: signed per school, can't be guessed", async () => {
    const code = certificateCode(S, 42);
    expect(certificateIdFromCode(S, code)).toBe(42);
    expect(certificateIdFromCode(other, code)).toBeNull();
    expect(certificateIdFromCode(S, code.replace(/.$/, (ch) => (ch === "A" ? "B" : "A")))).toBeNull();
    expect(certificateIdFromCode(S, "42")).toBeNull();
    expect(await verifyCertificate(forSchool(other), other, code)).toBeNull();
  });

  it("the register: newest first, by kind, year, status, number or name; only this school's", async () => {
    const all = await listCertificates(sdb(), parseRegisterParams({}));
    expect(all.total).toBe(15);
    expect(all.years).toEqual([2027, 2026]);
    expect(all.rows[0].number).toBe("TC/2027/0001"); // January's is the newest
    expect((await listCertificates(sdb(), parseRegisterParams({ kind: "TC", year: "2026" }))).rows.map((r) => r.number)).toEqual(["TC/2026/0002", "TC/2026/0001"]);
    expect((await listCertificates(sdb(), parseRegisterParams({ status: "CANCELLED" }))).total).toBe(1);
    expect((await listCertificates(sdb(), parseRegisterParams({ q: "Rahima" }))).rows.map((r) => r.number)).toEqual(["EXP/2026/0001"]);
    expect((await listCertificates(sdb(), parseRegisterParams({ q: "SC/2026" }))).total).toBe(2);
    expect((await listCertificates(forSchool(other), parseRegisterParams({}))).total).toBe(0);
    expect(parseRegisterParams({ kind: "NOPE", year: "26", page: "-3" })).toEqual({ kind: null, year: null, status: null, q: "", page: 1 });
  });
});
