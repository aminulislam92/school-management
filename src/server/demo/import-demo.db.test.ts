// npm run test:db — the demo import lists pass the import's own checks against the school they
// were made for; each file wrong on purpose shows exactly its mistake; one list admits for real.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { addClassSubject, ClassSubjectInput, saveElectiveRule } from "@/server/academic/class-subjects";
import { createSubject, NewSubjectInput } from "@/server/academic/subjects";
import { checkImport, readImportFile, runImport } from "@/server/students/import";
import { loadDemoSetup } from "./demo-setup";
import { demoCsv, demoImportFiles, demoReadme, type DemoFile } from "./import-demo";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);

const check = async (f: DemoFile) => {
  const file = await readImportFile(f.path, new TextEncoder().encode(demoCsv(f)).buffer as ArrayBuffer);
  if (!file.ok) throw new Error(`${f.path}: ${file.error}`);
  return { file, c: await checkImport(sdb(), id.session, file.rows) };
};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Demo ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 1000, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `demo-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `demo-${run}`, nameBn: "ডেমো", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "",
      district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `demo-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  const cls = (order: number) => db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order } }).then((c) => c.id);
  id.session = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } })).id;
  id.six = await cls(9);
  id.nine = await cls(12);
  id.science = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Science" } })).id;
  const sec = (classId: number, name: string, extra = {}) => db.section.create({ data: { schoolId: S, classId, name, ...extra } }).then((s) => s.id);
  id.sixA = await sec(id.six, "A");
  id.nineKa = await sec(id.nine, "ক"); // mixed: all three groups
  id.nineKha = await sec(id.nine, "খ", { groupId: id.science });
  // a student already in Six A: the list starts at roll 2
  const st = await db.student.create({ data: { schoolId: S, studentCode: `X-${run}`, nameBn: "আগের", nameEn: "Before", dateOfBirth: new Date("2015-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
  await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: id.session, classId: id.six, sectionId: id.sixA, roll: 1 } });

  const subject = async (code: string, nameEn: string, religion = "") => {
    await createSubject(sdb(), S, NewSubjectInput.parse({ kind: "SINGLE", nameBn: nameEn, nameEn, code, religion }), actor);
    return (await db.subject.findFirstOrThrow({ where: { schoolId: S, code } })).id;
  };
  const add = (classId: number, subjectId: number, type: string, extra: Record<string, string> = {}) =>
    addClassSubject(sdb(), S, ClassSubjectInput.parse({ classId: String(classId), subjectId: String(subjectId), groupId: "", type, writtenFull: "100", writtenPass: "", mcqFull: "", mcqPass: "", practicalFull: "", practicalPass: "", sortOrder: "", ...extra }), actor);
  // Class Nine teaches Islam and Hindu religion only: no Buddhist or Christian child in its lists
  await add(id.nine, await subject("111", "Islam", "ISLAM"), "RELIGION");
  await add(id.nine, await subject("112", "Hindu", "HINDU"), "RELIGION");
  // Science: Biology, Higher Math, Agriculture (4th only, needs Biology); pick 2, a 4th required
  const bio = await subject("138", "Biology");
  await add(id.nine, bio, "OPTIONAL", { groupId: String(id.science) });
  await add(id.nine, await subject("126", "Higher Math"), "OPTIONAL", { groupId: String(id.science) });
  await add(id.nine, await subject("134", "Agriculture"), "OPTIONAL", { groupId: String(id.science), fourthOnly: "on", fourthNeedsId: String(bio) });
  await saveElectiveRule(sdb(), S, { classId: id.nine, groupId: id.science, pick: 2, fourthRequired: true }, actor);
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.enrollmentSubject.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.studentGuardian.deleteMany({ where: { student: where } });
  await db.guardian.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.schoolCounter.deleteMany({ where });
  await db.electiveRule.deleteMany({ where });
  await db.classSubject.deleteMany({ where: { class: where } });
  await db.subject.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.subscription.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.staff.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
  await db.gradeScale.deleteMany({ where });
  await db.smsTemplate.deleteMany({ where });
  await db.leaveType.deleteMany({ where });
  await db.feeType.deleteMany({ where });
  await db.group.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("demo import lists", () => {
  let files: DemoFile[];

  it("one file per section (a mixed section: one per group), rolls after the students already there", async () => {
    const setup = (await loadDemoSetup(db, S))!;
    files = demoImportFiles(setup, { perSection: 12, seed: 7 });
    const lists = files.filter((f) => !f.path.startsWith("_"));
    expect(lists.map((f) => [f.path, f.rows.length])).toEqual([
      ["09-class-six/a.csv", 12],
      ["12-class-nine/ক-science.csv", 4], ["12-class-nine/ক-business-studies.csv", 4], ["12-class-nine/ক-humanities.csv", 4],
      ["12-class-nine/খ.csv", 12],
    ]);
    expect(lists[0].rows.map((r) => r.roll).slice(0, 2)).toEqual(["2", "3"]);
    expect(lists[1].rows[0].roll).toBe("1");
    expect(lists[2].rows[0].roll).toBe("5"); // the mixed section's rolls run on across its groups
    // the same seed, the same files
    expect(demoImportFiles(setup, { perSection: 12, seed: 7 }).map(demoCsv)).toEqual(files.map(demoCsv));
    expect(demoReadme("ডেমো", files, 12)).toContain("SMS");
  });

  it("every list passes the import's checks, with no warning", async () => {
    for (const f of files.filter((x) => !x.path.startsWith("_"))) {
      const { c } = await check(f);
      const wrong = c.rows.filter((r) => r.problems.length || r.warnings.length).map((r) => `${f.path}:${r.line} ${JSON.stringify(r.problems)} ${r.warnings}`);
      expect(wrong).toEqual([]);
      expect(c.formProblem).toBeNull();
    }
    // Class Nine: only the religions it teaches; science with two electives and a 4th
    const nine = files.filter((f) => f.path.startsWith("12-")).flatMap((f) => f.rows);
    expect(new Set(nine.map((r) => r.religion))).toEqual(new Set(["ইসলাম", "হিন্দু"].filter((x) => nine.some((r) => r.religion === x))));
    expect(nine.every((r) => r.religion === "ইসলাম" || r.religion === "হিন্দু")).toBe(true);
    const science = files.find((f) => f.path === "12-class-nine/খ.csv")!.rows;
    expect(science.every((r) => r.electives!.split(", ").length === 2 && r.fourth !== "")).toBe(true);
  });

  it("each file wrong on purpose shows exactly its mistake on line 5 (the warnings file only warns)", async () => {
    const wrong = files.filter((f) => f.path.startsWith("_errors/"));
    expect(wrong.length).toBe(13);
    for (const f of wrong) {
      const { c } = await check(f);
      if (!f.expect) {
        expect(c.rows.every((r) => r.problems.length === 0)).toBe(true);
        expect(c.rows.map((r) => r.warnings)).toEqual([["ageForClass"], ["birthRegYear"]]);
        continue;
      }
      const row = c.rows.find((r) => r.line === f.expect!.line)!;
      expect([f.path, row.problems]).toEqual([f.path, [{ column: f.expect.column, code: f.expect.code }]]);
      expect([f.path, c.rows.filter((r) => r.line !== f.expect!.line && r.problems.length).length]).toEqual([f.path, 0]);
    }
  });

  it("a list admits for real; brothers and sisters share the guardian", async () => {
    const f = files.find((x) => x.path === "12-class-nine/খ.csv")!;
    const { file } = await check(f);
    const r = await runImport(sdb(), S, id.session, file.rows, actor);
    if (!r.ok) throw new Error(JSON.stringify(r.check.rows.filter((x) => x.problems.length)));
    expect([r.created.length, r.failed.length]).toEqual([12, 0]);
    const phones = new Set(f.rows.map((x) => x.phone));
    expect(await db.guardian.count({ where: { schoolId: S } })).toBe(phones.size);
  });
});
