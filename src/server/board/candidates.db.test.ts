// npm run test:db — irregular SSC candidates: adding a past student and converting a regular,
// the fee bill, the school's exams (only their subjects, no merit place), removing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseExamForm } from "@/server/exams/exam-schema";
import { createExam } from "@/server/exams/exams";
import { markSheet } from "@/server/exams/marks";
import { processResults } from "@/server/results/process";
import { previewInvoices } from "@/server/fees/invoices";
import { promotionSetup } from "@/server/students/promotion";
import { CandidateInput } from "./board-schema";
import { addCandidate, billCandidate, boardSetup, findForBoard, listCandidates, removeCandidate, saveBoardResult, saveFeeRules, setStage, startingFee, updateCandidate } from "./candidates";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const admin = () => ({ id: id.admin, roles: ["ADMIN"] as const });
const input = (over: Record<string, unknown> = {}) =>
  CandidateInput.parse({ kind: "FAILED", examYear: "2027", prevYear: "2026", prevRoll: "123456", regNo: "1234567890", regSession: "2023-24", prevGpa: "", allSubjects: "", subjectIds: [String(id.math)], sectionId: String(id.sec), feeAmount: "1500", note: "", ...over });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `BRD ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `brd-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "বোর্ড", nameEn: "Board School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`brd-${run}`);
  other = await make(`brd2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.old = (await db.academicSession.create({ data: { schoolId: S, name: "2025", type: "SCHOOL", startDate: new Date("2025-01-01"), endDate: new Date("2025-12-31") } })).id;
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const ten = await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, level: "SECONDARY" }, orderBy: { order: "desc" } });
  id.ten = ten.id;
  const subject = async (code: string, nameEn: string, paperOfId: number | null = null) => (await db.subject.create({ data: { schoolId: S, code, nameBn: nameEn, nameEn, paperOfId, isCombined: false } })).id;
  id.bangla = await subject("B100", "Bangla");
  id.bangla1 = await subject("B101", "Bangla 1st", id.bangla);
  id.bangla2 = await subject("B102", "Bangla 2nd", id.bangla);
  id.math = await subject("B109", "Math");
  id.english = await subject("B107", "English");
  await db.classSubject.createMany({ data: [
    { classId: id.ten, subjectId: id.bangla1, writtenFull: 100, writtenPass: 33, sortOrder: 1 },
    { classId: id.ten, subjectId: id.bangla2, writtenFull: 100, writtenPass: 33, sortOrder: 2 },
    { classId: id.ten, subjectId: id.english, writtenFull: 100, writtenPass: 33, sortOrder: 3 },
    { classId: id.ten, subjectId: id.math, writtenFull: 100, writtenPass: 33, sortOrder: 4 },
  ] });
  id.sec = (await db.section.create({ data: { schoolId: S, classId: id.ten, name: "A" } })).id;
  const student = async (code: string, nameEn: string, status: "ACTIVE" | "GRADUATED") =>
    (await db.student.create({ data: { schoolId: S, studentCode: code, nameBn: nameEn, nameEn, dateOfBirth: new Date("2010-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2020-01-03"), status } })).id;
  // last year's class 10: failed the SSC (graduated in the software)
  id.past = await student("2020-0001", "Past Kid", "GRADUATED");
  await db.enrollment.create({ data: { schoolId: S, studentId: id.past, sessionId: id.old, classId: id.ten, sectionId: id.sec, roll: 5, status: "GRADUATED" } });
  // this year's class 10: two regulars (one made irregular later)
  id.reg = await student("2021-0001", "Regular Kid", "ACTIVE");
  id.regE = (await db.enrollment.create({ data: { schoolId: S, studentId: id.reg, sessionId: id.session, classId: id.ten, sectionId: id.sec, roll: 1 } })).id;
  id.conv = await student("2021-0002", "Convert Kid", "ACTIVE");
  id.convE = (await db.enrollment.create({ data: { schoolId: S, studentId: id.conv, sessionId: id.session, classId: id.ten, sectionId: id.sec, roll: 2 } })).id;
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.boardCandidateSubject.deleteMany({ where });
    await db.boardCandidate.deleteMany({ where });
    await db.boardFeeRule.deleteMany({ where });
    await db.mark.deleteMany({ where });
    await db.result.deleteMany({ where });
    await db.resultBatch.deleteMany({ where });
    await db.examSubject.deleteMany({ where: { exam: where } });
    await db.examClass.deleteMany({ where: { exam: where } });
    await db.exam.deleteMany({ where });
    await db.invoiceLine.deleteMany({ where: { invoice: where } });
    await db.invoice.deleteMany({ where });
    await db.leaveType.deleteMany({ where });
    await db.feeType.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.enrollmentSubject.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.subject.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.section.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.user.deleteMany({ where });
    await db.academicSession.deleteMany({ where });
    await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
    await db.gradeScale.deleteMany({ where });
    await db.smsTemplate.deleteMany({ where });
    await db.group.deleteMany({ where });
    await db.schoolClass.deleteMany({ where });
    await db.schoolSetting.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("irregular board candidates", () => {
  it("SSC is class 10 of this session; a two-paper subject is offered once", async () => {
    const setup = (await boardSetup(sdb(), "SSC"))!;
    expect([setup.cls.id, setup.session?.id]).toEqual([id.ten, id.session]);
    expect(setup.subjects.map((s) => s.code)).toEqual(["B100", "B107", "B109"]);
    expect(await boardSetup(sdb(), "HSC")).toBeNull(); // no college here
  });

  it("finds past students to add and this year's regulars to convert", async () => {
    const setup = (await boardSetup(sdb(), "SSC"))!;
    expect((await findForBoard(sdb(), setup, "Past")).map((r) => [r.studentCode, r.can])).toEqual([["2020-0001", "add"]]);
    expect((await findForBoard(sdb(), setup, "Kid")).map((r) => r.can).sort()).toEqual(["add", "convert", "convert"]);
    expect(await findForBoard(forSchool(other), setup, "Past")).toEqual([]);
  });

  it("the fee rule gives a new candidate's fee", async () => {
    await saveFeeRules(sdb(), S, "SSC", { FAILED: { amount: "1000.00", perSubject: "250.00" }, NOT_SAT: { amount: "2500.00", perSubject: "0.00" } }, id.admin);
    const setup = (await boardSetup(sdb(), "SSC"))!;
    expect(startingFee(setup, "FAILED", false, 2)).toBe("1500.00");
    expect(startingFee(setup, "NOT_SAT", true, 0)).toBe("2500.00");
  });

  it("a past student gets an IRREGULAR enrollment (roll 901), stays GRADUATED; only once", async () => {
    const r = await addCandidate(sdb(), S, "SSC", id.past, input(), id.admin);
    if (!r.ok) throw new Error(JSON.stringify(r));
    id.pastC = r.id;
    const c = await db.boardCandidate.findUniqueOrThrow({ where: { id: r.id }, include: { enrollment: true, subjects: true } });
    expect([c.enrollment.status, c.enrollment.roll, c.enrollment.sessionId, c.kind, c.convertedFromRegular, c.subjects.map((s) => s.subjectId)]).toEqual(["IRREGULAR", 901, id.session, "FAILED", false, [id.math]]);
    id.pastE = c.enrollmentId;
    expect((await db.student.findUniqueOrThrow({ where: { id: id.past } })).status).toBe("GRADUATED");
    expect(await addCandidate(sdb(), S, "SSC", id.past, input(), id.admin)).toEqual({ ok: false, error: "already" });
    expect((await db.auditLog.findFirst({ where: { schoolId: S, entity: "BoardCandidate", action: "CREATE" } }))?.after).toMatchObject({ student: "2020-0001", subjects: "B109" });
  });

  it("a regular of this year's class 10 is converted (same section and roll)", async () => {
    const r = await addCandidate(sdb(), S, "SSC", id.conv, input({ kind: "NOT_SAT", prevYear: "", subjectIds: [], feeAmount: "2500" }), id.admin);
    if (!r.ok) throw new Error(JSON.stringify(r));
    id.convC = r.id;
    const e = await db.enrollment.findUniqueOrThrow({ where: { id: id.convE } });
    expect([e.status, e.roll]).toEqual(["IRREGULAR", 2]);
    expect((await db.boardCandidate.findUniqueOrThrow({ where: { id: r.id } })).allSubjects).toBe(true);
  });

  it("checks the section and subjects through this school", async () => {
    expect(await addCandidate(sdb(), S, "SSC", id.reg, input({ sectionId: "999999" }), id.admin)).toMatchObject({ ok: false, errors: { sectionId: "section" } });
    expect(await addCandidate(sdb(), S, "SSC", id.reg, input({ subjectIds: ["999999"] }), id.admin)).toMatchObject({ ok: false, errors: { subjectIds: "subjects" } });
  });

  it("the fee: billed once on the enrollment; a new amount follows; never below what was paid", async () => {
    const b = await billCandidate(sdb(), S, id.pastC, "2026-11-30", id.admin);
    if (!b.ok) throw new Error(JSON.stringify(b));
    expect(await billCandidate(sdb(), S, id.pastC, "2026-11-30", id.admin)).toEqual({ ok: false, error: "billed" });
    const inv = await db.invoice.findUniqueOrThrow({ where: { id: b.invoiceId }, include: { feeType: true, lines: true } });
    expect([inv.enrollmentId, inv.totalAmount.toFixed(2), inv.feeType.frequency, inv.lines.length]).toEqual([id.pastE, "1500.00", "ONE_TIME", 1]);
    // two subjects now: the fee follows
    expect(await updateCandidate(sdb(), S, id.pastC, input({ subjectIds: [String(id.math), String(id.bangla)], feeAmount: "1750" }), id.admin)).toEqual({ ok: true });
    expect((await db.invoice.findUniqueOrThrow({ where: { id: b.invoiceId } })).totalAmount.toFixed(2)).toBe("1750.00");
    await db.invoice.update({ where: { id: b.invoiceId }, data: { paidAmount: "1000", status: "PARTIAL" } });
    expect(await updateCandidate(sdb(), S, id.pastC, input({ subjectIds: [String(id.math), String(id.bangla)], feeAmount: "900" }), id.admin)).toMatchObject({ ok: false, errors: { feeAmount: "belowPaid" } });
    const [row] = (await listCandidates(sdb(), "SSC", { examYear: 2027, kind: "FAILED", stage: null, fee: null, q: "" }));
    expect(row.fee).toEqual({ billed: true, total: "1750.00", paid: "1000.00", due: "750.00" });
    expect((await listCandidates(sdb(), "SSC", { examYear: null, kind: null, stage: null, fee: "paid", q: "" })).length).toBe(0);
  });

  it("not in the class's monthly bills or the promotion", async () => {
    const tuition = await db.feeType.create({ data: { schoolId: S, nameBn: "বেতন", nameEn: `Tuition ${run}`, frequency: "MONTHLY" } });
    await db.feeStructure.create({ data: { schoolId: S, sessionId: id.session, classId: id.ten, feeTypeId: tuition.id, amount: "500" } });
    const p = await previewInvoices(sdb(), { sessionId: id.session, feeTypeId: tuition.id, classIds: [id.ten], period: { kind: "MONTHLY", from: "2026-01", to: "2026-01" } }, "2026-01-05");
    expect(p.ok && p.count).toBe(1); // the one regular left
    await db.feeStructure.deleteMany({ where: { schoolId: S } });
    const promo = (await promotionSetup(sdb(), id.session, id.ten, "section", new Date()))!;
    expect([promo.rows.map((r) => r.studentCode), promo.done]).toEqual([["2021-0001"], 0]);
  });

  it("the school's exam: an irregular sits only their subjects (both papers), no merit place", async () => {
    const p = parseExamForm({ name: "Test", type: "OTHER", sessionId: String(id.session), startDate: "", endDate: "", classIds: [String(id.ten)] });
    if (!p.ok) throw new Error("form");
    const ex = await createExam(sdb(), S, p.data, id.admin);
    if (!ex.ok) throw new Error("exam");
    const es = async (subjectId: number) => (await db.examSubject.findFirstOrThrow({ where: { examId: ex.id, subjectId } })).id;
    const sheet = async (subjectId: number) => (await markSheet(sdb(), admin(), ex.id, id.sec, await es(subjectId)))!.students.map((s) => [s.roll, s.irregular]);
    expect(await sheet(id.math)).toEqual([[1, false], [2, true], [901, true]]);
    expect(await sheet(id.english)).toEqual([[1, false], [2, true]]); // 901 doesn't sit English
    expect(await sheet(id.bangla1)).toEqual([[1, false], [2, true], [901, true]]); // Bangla = both papers
    for (const [subjectId, marks] of [[id.bangla1, [80, 70, 60]], [id.bangla2, [80, 70, 60]], [id.english, [80, 70]], [id.math, [90, 20, 95]]] as [number, number[]][]) {
      const examSubjectId = await es(subjectId);
      const who = [id.regE, id.convE, id.pastE].slice(0, marks.length);
      await db.mark.createMany({ data: who.map((enrollmentId, i) => ({ schoolId: S, examSubjectId, enrollmentId, written: String(marks[i]), enteredById: id.admin })) });
    }
    const r = await processResults(sdb(), S, { sessionId: id.session, classId: id.ten, kind: "EXAM", examId: ex.id }, id.admin);
    if (!r.ok) throw new Error(JSON.stringify(r));
    const rows = await db.result.findMany({ where: { batchId: r.batchId }, include: { enrollment: { select: { roll: true } } }, orderBy: { enrollment: { roll: "asc" } } });
    expect(rows.map((x) => [x.enrollment.roll, x.isPassed, x.meritPosition, (x.details as { subjects: unknown[] }).subjects.length, (x.details as { irregular?: boolean }).irregular ?? false])).toEqual([
      [1, true, 1, 3, false],
      [2, false, null, 3, true], // all subjects; failed Math
      [901, true, null, 2, true], // Bangla and Math only
    ]);
  });

  it("stage and the board's result; removing only while nothing hangs on it", async () => {
    expect(await setStage(sdb(), S, id.pastC, "FORM_FILLED", id.admin)).toEqual({ ok: true });
    expect(await saveBoardResult(sdb(), S, id.pastC, { passed: true, gpa: "4.25" }, id.admin)).toEqual({ ok: true });
    expect(await db.boardCandidate.findUniqueOrThrow({ where: { id: id.pastC } })).toMatchObject({ stage: "RESULT", boardPassed: true });
    expect(await removeCandidate(sdb(), S, id.pastC, id.admin)).toEqual({ ok: false, error: "inUse" }); // marks and a payment
    await db.result.deleteMany({ where: { enrollmentId: id.convE } });
    await db.mark.deleteMany({ where: { enrollmentId: id.convE } });
    expect(await removeCandidate(sdb(), S, id.convC, id.admin)).toEqual({ ok: true });
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: id.convE } })).status).toBe("ACTIVE"); // studies on as a regular
    expect(await removeCandidate(forSchool(other), other, id.pastC, id.admin)).toEqual({ ok: false, error: "notFound" });
  });
});
