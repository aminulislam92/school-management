// npm run test:db — subject stages: a code is unique within its stage (SSC 109 Mathematics and
// HSC 109+110 Economics side by side), a class takes only its own stage's subjects and ALL ones,
// and the CSV imports find a code in the class's own stage.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { parseClassSubjectCsv } from "./class-subject-import-schema";
import { addClassSubject, ClassSubjectInput, copyClassSubjects, listClassSubjects, pickableSubjects, planClassSubjectImport } from "./class-subjects";
import { createSubject, NewSubjectInput, updateSubject } from "./subjects";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
let nine: { id: number; nameBn: string };
let ten: { id: number; nameBn: string };
let eleven: { id: number; nameBn: string };
const sdb = () => forSchool(S);
const add = (o: Record<string, string>) => createSubject(sdb(), S, NewSubjectInput.parse(o), actor);
const subject = (code: string, stage: string) => db.subject.findFirstOrThrow({ where: { schoolId: S, code, stage: stage as never } });
const place = (classId: number, subjectId: number) =>
  addClassSubject(sdb(), S, ClassSubjectInput.parse({ classId: String(classId), subjectId: String(subjectId), groupId: "", type: "COMPULSORY", writtenFull: "70", writtenPass: "", mcqFull: "30", mcqPass: "", practicalFull: "", practicalPass: "", sortOrder: "" }), actor);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `STG ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `stg-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({ code: `stg-${run}`, nameBn: "স্তর স্কুল", nameEn: "Stage School", eiin: "", board: "", levels: ["SECONDARY", "HIGHER_SECONDARY"], phone: "", email: "", district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `stg-${run}@school.test`, adminPhone: "" }),
    actor, new Date(),
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  const cls = (order: number) => db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order }, select: { id: true, nameBn: true } });
  [nine, ten, eleven] = await Promise.all([cls(12), cls(13), cls(14)]);
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.classSubject.deleteMany({ where: { class: where } });
  await db.subject.deleteMany({ where: { ...where, paperOfId: { not: null } } });
  await db.subject.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.subscription.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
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

describe("subject stages", () => {
  it("the same code in two stages, not twice in one, never beside ALL", async () => {
    expect(await add({ kind: "SINGLE", nameBn: "গণিত", nameEn: "Mathematics", code: "109", religion: "", stage: "SECONDARY" })).toEqual({ ok: true });
    expect(await add({ kind: "TWO_PAPER", nameBn: "অর্থনীতি", nameEn: "Economics", code1: "109", code2: "110", stage: "HIGHER_SECONDARY" })).toEqual({ ok: true });
    expect(await add({ kind: "SINGLE", nameBn: "আবার", nameEn: "Again", code: "109", religion: "", stage: "SECONDARY" })).toMatchObject({ ok: false, error: "codeTaken" });
    expect(await add({ kind: "SINGLE", nameBn: "সবার", nameEn: "All", code: "109", religion: "" })).toMatchObject({ ok: false, error: "codeTaken" }); // ALL clashes with both
    expect(await add({ kind: "TWO_PAPER", nameBn: "বাংলা", nameEn: "Bangla", code1: "101", code2: "102" })).toEqual({ ok: true }); // ALL
    expect(await add({ kind: "SINGLE", nameBn: "বাংলা", nameEn: "Bangla", code: "101", religion: "", stage: "PRIMARY" })).toMatchObject({ ok: false, error: "codeTaken" });
    expect((await subject("110", "HIGHER_SECONDARY")).paperOfId).not.toBeNull(); // papers carry the stage
  });

  it("a class picks and takes only its own stage's subjects and ALL ones", async () => {
    const codes = async (level: "SECONDARY" | "HIGHER_SECONDARY") => (await pickableSubjects(sdb(), level)).map((s) => s.code);
    expect(await codes("SECONDARY")).toEqual(["101+102", "109"]);
    expect(await codes("HIGHER_SECONDARY")).toEqual(["101+102", "109+110"]);
    const eco = await subject("109+110", "HIGHER_SECONDARY");
    expect(await place(nine.id, eco.id)).toMatchObject({ ok: false, error: "stageMismatch" });
    expect(await place(eleven.id, eco.id)).toMatchObject({ ok: true, count: 2 });
    expect(await place(nine.id, (await subject("109", "SECONDARY")).id)).toMatchObject({ ok: true });
  });

  it("copying Class Nine into Eleven leaves the SSC subjects out", async () => {
    await place(nine.id, (await subject("101+102", "ALL")).id);
    expect(await copyClassSubjects(sdb(), S, nine.id, eleven.id, actor)).toEqual({ ok: true, count: 2 }); // Bangla's two papers, not SSC Mathematics
    expect((await listClassSubjects(sdb(), eleven.id)).map((r) => r.subject.code).sort()).toEqual(["101", "102", "109", "110"]);
  });

  it("the class-subjects CSV finds 109 in each class's own stage", async () => {
    await add({ kind: "SINGLE", nameBn: "আইসিটি", nameEn: "ICT", code: "275", religion: "", stage: "HIGHER_SECONDARY" });
    const parsed = parseClassSubjectCsv(
      "class,subject_code,written_full,mcq_full\n" + [`${ten.nameBn},109,70,30`, `দ্বাদশ শ্রেণি,110,70,30`, `${ten.nameBn},275,50,25`, `${ten.nameBn},999,70,30`].join("\n"),
    );
    if (!parsed.ok) throw new Error(parsed.error);
    const plan = await planClassSubjectImport(sdb(), parsed.lines);
    expect(plan.map((l) => [l.status, l.subjectLabel?.code ?? null, l.errors])).toEqual([
      ["new", "109", []],
      ["new", "109+110", []], // a paper's code means its whole subject, in Twelve's stage
      ["error", null, ["subjectWrongStage"]],
      ["error", null, ["subjectUnknown"]],
    ]);
  });

  it("a subject's stage changes only where it fits", async () => {
    const math = await subject("109", "SECONDARY");
    const keep = { nameBn: "গণিত", nameEn: "Mathematics", code: "109", religion: null };
    expect(await updateSubject(sdb(), S, math.id, { ...keep, stage: "HIGHER_SECONDARY" }, actor)).toMatchObject({ ok: false, error: "codeTakenInStage" });
    await add({ kind: "SINGLE", nameBn: "বিজ্ঞান", nameEn: "Science", code: "127", religion: "", stage: "SECONDARY" });
    const sci = await subject("127", "SECONDARY");
    await place(nine.id, sci.id);
    expect(await updateSubject(sdb(), S, sci.id, { nameBn: "বিজ্ঞান", nameEn: "Science", code: "127", religion: null, stage: "PRIMARY" }, actor)).toMatchObject({ ok: false, error: "stageUsedElsewhere" });
    expect(await updateSubject(sdb(), S, sci.id, { nameBn: "বিজ্ঞান", nameEn: "Science", code: "127", religion: null, stage: "ALL" }, actor)).toEqual({ ok: true });
  });
});
