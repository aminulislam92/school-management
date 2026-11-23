// npm run test:db — the register page and its file (T13.8): the whole filtered list for Excel,
// a TC can't be cancelled from the register (it goes with the student's leaving), and the demo
// fills an empty register once.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { fillCertificateDemo } from "@/server/demo/certificate-demo";
import { parseRegisterParams } from "./certificate-schema";
import { allCertificates, cancelCertificate, issueCertificate } from "./register";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let student: number;
const sdb = () => forSchool(S);
const now = new Date("2026-06-10T06:00:00Z");

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `rp-${run}`, nameBn: "রেজিস্টার স্কুল", nameEn: "RP School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `rp2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `rp-${run}@x.test` } })).id;
  student = (await db.student.create({
    data: { schoolId: S, studentCode: `2026-${run.slice(-4)}`, nameBn: "রাকিব হাসান", nameEn: "Rakib Hasan", dateOfBirth: new Date("2012-01-10"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2020-01-02") },
  })).id;
  for (const [i, phone] of ["01700000011", "01700000012", "01700000013"].entries()) {
    await db.staff.create({ data: { schoolId: S, phone, nameEn: `Teacher ${i + 1}`, designation: "সহকারী শিক্ষক", joiningDate: new Date("2018-01-01") } });
  }
  await db.staff.create({ data: { schoolId: other, phone: "01700000014", nameEn: "Theirs", designation: "শিক্ষক", joiningDate: new Date("2018-01-01") } });
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.certificate.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.user.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
});

describe("the certificate register page (T13.8)", () => {
  it("the demo fills an empty register once: staff certificates, one cancelled; only this school's staff", async () => {
    const r = await fillCertificateDemo(sdb(), S, actor, now);
    expect(r).toEqual({ added: 3, skipped: false }); // no student studying now: staff only
    expect(await fillCertificateDemo(sdb(), S, actor, now)).toEqual({ added: 0, skipped: true });
    const all = await allCertificates(sdb(), parseRegisterParams({}));
    expect(all.rows.map((c) => c.number).sort()).toEqual(["EXP/2026/0001", "SRV/2026/0001", "SRV/2026/0002"]);
    expect(all.rows.filter((c) => c.status === "CANCELLED").map((c) => c.number)).toEqual(["SRV/2026/0002"]);
    expect(all.more).toBe(false);
    expect((await allCertificates(forSchool(other), parseRegisterParams({}))).rows).toEqual([]);
  });

  it("the file follows the filters", async () => {
    const f = (p: Record<string, string>) => allCertificates(sdb(), parseRegisterParams(p)).then((x) => x.rows.map((c) => c.number).sort());
    expect(await f({ kind: "STAFF_SERVICE" })).toEqual(["SRV/2026/0001", "SRV/2026/0002"]);
    expect(await f({ status: "CANCELLED" })).toEqual(["SRV/2026/0002"]);
    expect(await f({ q: "Teacher 3" })).toEqual(["EXP/2026/0001"]);
    expect(await f({ year: "2025" })).toEqual([]);
  });

  it("a TC isn't cancelled from the register", async () => {
    const tc = await issueCertificate(sdb(), S, { kind: "TC", studentId: student, name: "রাকিব হাসান", data: {} }, actor, now);
    expect(await cancelCertificate(sdb(), S, tc.ok ? tc.id : 0, "ভুল করে দেওয়া", actor)).toEqual({ ok: false, error: "tc" });
  });
});
