// npm run test:db — many subjects from one CSV file: new ones added in one go, codes already
// here skipped (nothing changed), wrong lines left out, another school untouched.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { parseSubjectCsv, SAMPLE_CSV } from "./subject-import-schema";
import { createSubject, importSubjects, listSubjects, NewSubjectInput, planSubjectImport } from "./subjects";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
const lines = (text: string) => {
  const r = parseSubjectCsv(text);
  if (!r.ok) throw new Error(r.error);
  return r.lines;
};

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `imp-a-${run}`, nameBn: "A", nameEn: "A", levels: ["SECONDARY"] } })).id;
  other = (await db.school.create({ data: { code: `imp-b-${run}`, nameBn: "B", nameEn: "B", levels: ["SECONDARY"] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `imp-${run}@x.test` } })).id;
  // the other school already has Mathematics: that mustn't count here
  await createSubject(forSchool(other), other, NewSubjectInput.parse({ kind: "SINGLE", nameBn: "গণিত", nameEn: "Mathematics", code: "109", religion: "" }), actor);
  // this school already has English
  await createSubject(forSchool(S), S, NewSubjectInput.parse({ kind: "TWO_PAPER", nameBn: "ইংরেজি", nameEn: "English", code1: "107", code2: "108" }), actor);
});

afterAll(async () => {
  const where = { schoolId: { in: [S, other] } };
  await db.subject.deleteMany({ where: { ...where, paperOfId: { not: null } } });
  await db.subject.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.school.deleteMany({ where: { id: { in: [S, other] } } });
  await db.$disconnect();
});

describe("CSV import", () => {
  it("the preview: new, already here, wrong — and nothing saved yet", async () => {
    const plan = await planSubjectImport(forSchool(S), lines(SAMPLE_CSV + "abc,,X,,\n"));
    // 107 is here for every class (ALL), so the secondary 107 clashes; HSC 109+110 sits beside SSC 109
    expect(plan.map((l) => [l.code, l.status])).toEqual([["101", "new"], ["107", "exists"], ["109", "new"], ["111", "new"], ["112", "new"], ["109", "new"], ["abc", "error"]]);
    expect(plan[1].here).toEqual(["107", "108", "107+108"]);
    expect(plan.map((l) => l.viaAll)).toEqual([false, true, false, false, false, false, false]); // 107 is taken by the ALL English: the page says so
    expect(await db.subject.count({ where: { schoolId: S } })).toBe(3);
  });

  it("saves only the new ones, papers included, with one audit line", async () => {
    const r = await importSubjects(forSchool(S), S, lines(SAMPLE_CSV), actor);
    expect(r.added).toBe(5);
    // listed by stage (every class's first), then code
    const codes = (await listSubjects(forSchool(S))).map((s) => `${s.code}${s.stage === "ALL" ? "" : `@${s.stage}`}`);
    expect(codes).toEqual([
      "107+108", "107", "108",
      "101+102@SECONDARY", "101@SECONDARY", "102@SECONDARY", "109@SECONDARY", "111@SECONDARY", "112@SECONDARY",
      "109+110@HIGHER_SECONDARY", "109@HIGHER_SECONDARY", "110@HIGHER_SECONDARY",
    ]);
    const islam = await db.subject.findFirstOrThrow({ where: { schoolId: S, code: "111" } });
    expect(islam.stage).toBe("SECONDARY");
    expect(islam.religion).toBe("ISLAM");
    const paper = await db.subject.findFirstOrThrow({ where: { schoolId: S, code: "102" } });
    expect(paper.nameBn).toBe("বাংলা দ্বিতীয় পত্র");
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "IMPORT", entity: "Subject" } });
    expect(log.after).toMatchObject({ added: 5 });
    // the other school's subjects are as they were
    expect(await db.subject.count({ where: { schoolId: other } })).toBe(1);
  });

  it("the same file again adds nothing", async () => {
    const r = await importSubjects(forSchool(S), S, lines(SAMPLE_CSV), actor);
    expect(r.added).toBe(0);
    expect(r.plan.every((l) => l.status === "exists")).toBe(true);
  });
});
