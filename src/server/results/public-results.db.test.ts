// npm run test:db — the website's result search (public-results.ts).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { findPublicResult, publicMarksheetAllowed, publicResultChoices, publicResultsSettings, recentPublicResults } from "./public-results";
import type { LookupInput } from "./public-results-rules";

const run = Date.now().toString(36);
let S: number;
let other: number;
let planId: number;
let actor: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const now = new Date("2026-12-23T08:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000);
const ON = { on: true, needDob: true, showMarks: false };

const subjects = [
  { key: "1", code: "101", nameBn: "বাংলা", nameEn: "Bangla", kind: "COMPULSORY", obtained: 72, full: 100, percent: 72, letter: "A", point: 4, failed: false, failedParts: [], absent: false, missing: false },
  { key: "2", code: "147", nameBn: "শারীরিক শিক্ষা", nameEn: "PE", kind: "EXTRA", obtained: 0, full: 100, percent: 0, letter: "F", point: 0, failed: true, failedParts: [], absent: false, missing: true },
];

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `PubRes ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `pubres-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "রেজাল্ট স্কুল", nameEn: "Result School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`pubres-${run}`);
  other = await make(`pubres2-${run}`);
  const session = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } })).id;
  const nine = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 12 } })).id;
  const secA = (await db.section.create({ data: { schoolId: S, classId: nine, name: "A" } })).id;
  const secB = (await db.section.create({ data: { schoolId: S, classId: nine, name: "B" } })).id;
  id.secA = secA;
  const student = async (code: string, name: string, sectionId: number, roll: number) => {
    const s = await db.student.create({ data: { schoolId: S, studentCode: `${run}-${code}`, nameBn: name, nameEn: name, dateOfBirth: new Date("2012-05-01"), gender: "FEMALE", religion: "ISLAM", admissionDate: new Date("2026-01-05") } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: session, classId: nine, sectionId, roll } })).id;
  };
  const mina = await student("1", "মিনা", secA, 1);
  const rina = await student("2", "রিনা", secA, 2);
  const tina = await student("3", "টিনা", secB, 2); // roll 2 in both sections
  const batch = (data: object) => db.resultBatch.create({ data: { schoolId: S, sessionId: session, classId: nine, kind: "FINAL", status: "PUBLISHED", ...data } }).then((b) => b.id);
  id.shown = await batch({ publishedAt: hoursAgo(2) });
  id.draft = await batch({ status: "PROCESSED", publishedAt: null });
  id.later = await batch({ publishedAt: new Date(now.getTime() + 3600_000) }); // scheduled
  id.kept = await batch({ publishedAt: hoursAgo(1), onWebsite: false });
  const result = (batchId: number, enrollmentId: number, merit: number) =>
    db.result.create({ data: { schoolId: S, batchId, enrollmentId, totalMarks: 72, gpa: 4, letterGrade: "A", isPassed: true, failedSubjects: 0, meritPosition: merit, details: { graded: true, uncapped: 4, fullMarks: 100, sectionPosition: merit, subjects } } }).then((r) => r.id);
  id.minaResult = await result(id.shown, mina, 1);
  await result(id.shown, rina, 2);
  await result(id.shown, tina, 3);
  for (const b of [id.draft, id.later, id.kept]) await result(b, mina, 1);
});

afterAll(async () => {
  for (const s of [S, other]) {
    await db.result.deleteMany({ where: { schoolId: s } });
    await db.resultBatch.deleteMany({ where: { schoolId: s } });
  }
});

const ask = (over: Partial<LookupInput> = {}): LookupInput => ({ batchId: id.shown, sectionId: null, roll: 1, dob: "2012-05-01", answer: "", token: "", ...over });

describe("the website's result search", () => {
  it("is off until the school turns it on", async () => {
    expect(await publicResultsSettings(sdb())).toEqual({ on: false, needDob: true, showMarks: false });
    expect(await recentPublicResults(sdb(), now)).toEqual([]);
  });

  it("offers only results visible now and left on the website, with their sections", async () => {
    const c = await publicResultChoices(sdb(), now);
    expect(c.map((x) => x.id)).toEqual([id.shown]);
    expect(c[0].sections.map((s) => s.name)).toEqual(["A", "B"]);
    expect(await publicResultChoices(forSchool(other), now)).toEqual([]);
  });

  it("finds the roll with the right date of birth; a wrong date looks like a wrong roll", async () => {
    const found = await findPublicResult(sdb(), ask(), ON, now);
    expect(found.ok && [found.result.student.nameEn, found.result.merit, found.result.total]).toEqual(["মিনা", 1, null]); // no marks while marks are off
    expect(found.ok && found.result.subjects.map((s) => [s.code, s.extra, s.obtained])).toEqual([["101", false, null], ["147", true, null]]);
    expect(await findPublicResult(sdb(), ask({ dob: "2012-05-02" }), ON, now)).toEqual({ ok: false, error: "notFound" });
    expect(await findPublicResult(sdb(), ask({ roll: 9 }), ON, now)).toEqual({ ok: false, error: "notFound" });
    // the date not asked: the roll alone
    expect((await findPublicResult(sdb(), ask({ dob: null }), { ...ON, needDob: false }, now)).ok).toBe(true);
  });

  it("a draft, a scheduled one before its time, and one kept off the website: not found", async () => {
    for (const b of [id.draft, id.later, id.kept]) expect(await findPublicResult(sdb(), ask({ batchId: b }), ON, now)).toEqual({ ok: false, error: "notFound" });
    expect(await findPublicResult(forSchool(other), ask(), ON, now)).toEqual({ ok: false, error: "notFound" });
  });

  it("a roll in two sections asks for the section", async () => {
    expect(await findPublicResult(sdb(), ask({ roll: 2 }), ON, now)).toEqual({ ok: false, error: "section" });
    const a = await findPublicResult(sdb(), ask({ roll: 2, sectionId: id.secA }), ON, now);
    expect(a.ok && a.result.student.nameEn).toBe("রিনা");
  });

  it("shows marks only when the school says so, and counts the searches", async () => {
    const before = (await db.resultBatch.findUniqueOrThrow({ where: { id: id.shown } })).webLookups;
    const f = await findPublicResult(sdb(), ask(), { ...ON, showMarks: true }, now);
    expect(f.ok && [f.result.total, f.result.fullMarks, f.result.subjects[0].obtained]).toEqual([72, 100, 72]);
    expect((await db.resultBatch.findUniqueOrThrow({ where: { id: id.shown } })).webLookups).toBe(before + 1);
  });

  it("the marksheet: only while the search is on with marks, and the result still shown", async () => {
    expect(await publicMarksheetAllowed(sdb(), id.minaResult, now)).toBe(false); // search off
    await db.schoolWebsite.upsert({ where: { schoolId: S }, update: { showResults: true, resultsShowMarks: true }, create: { schoolId: S, showResults: true, resultsShowMarks: true } });
    expect(await publicMarksheetAllowed(sdb(), id.minaResult, now)).toBe(true);
    expect(await publicMarksheetAllowed(forSchool(other), id.minaResult, now)).toBe(false);
    expect((await recentPublicResults(sdb(), now)).map((r) => r.id)).toEqual([id.shown]);
    await db.schoolWebsite.update({ where: { schoolId: S }, data: { resultsShowMarks: false } });
    expect(await publicMarksheetAllowed(sdb(), id.minaResult, now)).toBe(false);
  });
});
