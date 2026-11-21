// npm run test:db — the studying and character certificates (T13.5): a studying certificate
// only while studying; a character certificate for a former student says so; only this school's.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { attestationStart, issueAttestation } from "./attestation";
import { AttestationInput } from "./attestation-schema";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let former: number;
const sdb = () => forSchool(S);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `at-${run}`, nameBn: "প্রত্যয়ন স্কুল", nameEn: "AT School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `at2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `at-${run}@x.test` } })).id;
  // left, no enrollment this session: not studying
  former = (await db.student.create({
    data: { schoolId: S, studentCode: `2024-${run.slice(-4)}`, nameBn: "সাদিয়া আক্তার", nameEn: "Sadia Akter", motherName: "রহিমা বেগম", dateOfBirth: new Date("2008-01-10"), gender: "FEMALE", religion: "ISLAM", admissionDate: new Date("2019-01-02"), status: "LEFT" },
  })).id;
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.certificate.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.user.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
});

describe("studying and character certificates (T13.5)", () => {
  it("a former student: no studying certificate; a character certificate says 'former'", async () => {
    expect((await attestationStart(sdb(), former))?.studying).toBe(false);
    expect(await issueAttestation(sdb(), S, former, AttestationInput.parse({ kind: "STUDYING" }), actor)).toEqual({ ok: false, error: "notStudying" });
    const r = await issueAttestation(sdb(), S, former, AttestationInput.parse({ kind: "CHARACTER", purpose: "  পাসপোর্ট ", conduct: "" }), actor, new Date("2026-06-10T06:00:00Z"));
    expect(r).toMatchObject({ ok: true, number: "CC/2026/0001" });
    const c = await db.certificate.findUniqueOrThrow({ where: { id: r.ok ? r.id : 0 } });
    expect(c.data).toMatchObject({ nameEn: "Sadia Akter", motherName: "রহিমা বেগম", studying: false, class: null, purpose: "পাসপোর্ট", conduct: null });
  });

  it("another school's student isn't found; a bad kind is refused by the form", async () => {
    expect(await attestationStart(forSchool(other), former)).toBeNull();
    expect(await issueAttestation(forSchool(other), other, former, AttestationInput.parse({ kind: "CHARACTER" }), actor)).toEqual({ ok: false, error: "notFound" });
    expect(AttestationInput.safeParse({ kind: "TC" }).success).toBe(false);
    expect(AttestationInput.safeParse({ kind: "CHARACTER", purpose: "ক".repeat(101) }).success).toBe(false);
  });
});
