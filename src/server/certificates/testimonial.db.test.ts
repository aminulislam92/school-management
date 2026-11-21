// npm run test:db — the testimonial (T13.4): the form starts from the school's board and the
// student's class; saving writes it to the register with what it will print; only this school's.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { issueTestimonial, testimonialStart } from "./testimonial";
import { testimonialInput } from "./testimonial-schema";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let student: number;
const sdb = () => forSchool(S);
const NOW = new Date("2026-06-10T06:00:00Z");

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `tm-${run}`, nameBn: "প্রশংসা স্কুল", nameEn: "TM School", levels: [], board: "Mymensingh" } })).id;
  other = (await db.school.create({ data: { code: `tm2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `tm-${run}@x.test` } })).id;
  student = (await db.student.create({
    data: { schoolId: S, studentCode: `2025-${run.slice(-4)}`, nameBn: "রাকিব হাসান", nameEn: "Rakib Hasan", fatherName: "আব্দুল করিম", dateOfBirth: new Date("2009-03-05"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2020-01-02") },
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

describe("testimonial (T13.4)", () => {
  it("starts from the school's board; another school's student isn't found", async () => {
    const s = await testimonialStart(sdb(), student, NOW);
    expect(s?.initial).toMatchObject({ exam: "SSC", year: "2026", board: "Mymensingh", roll: "", regNo: "" });
    expect(await testimonialStart(forSchool(other), student, NOW)).toBeNull();
  });

  it("saved with what it will print, numbered TM/<year>/…; only this school's", async () => {
    const input = testimonialInput(2026).parse({ exam: "SSC", year: "2025", board: "Mymensingh", roll: "123456", regNo: "1912345678", session: "2022-23", group: "বিজ্ঞান", gpa: "4.83", conduct: "" });
    const r = await issueTestimonial(sdb(), S, student, input, actor, NOW);
    expect(r).toMatchObject({ ok: true, number: "TM/2026/0001" });
    const c = await db.certificate.findUniqueOrThrow({ where: { id: r.ok ? r.id : 0 } });
    expect([c.kind, c.studentId, c.name]).toEqual(["TESTIMONIAL", student, "রাকিব হাসান"]);
    expect(c.data).toMatchObject({ nameEn: "Rakib Hasan", fatherName: "আব্দুল করিম", dateOfBirth: "2009-03-05", exam: "SSC", year: 2025, board: "Mymensingh", roll: "123456", gpa: "4.83", conduct: null });
    expect(await issueTestimonial(forSchool(other), other, student, input, actor, NOW)).toEqual({ ok: false, error: "notFound" });
  });
});
