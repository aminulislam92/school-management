// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseExamForm } from "./exam-schema";
import { createExam, getExam } from "./exams";
import ExcelJS from "exceljs";
import { marksTemplate } from "./marks-excel";
import { markSheet, myMarkSheets, previewMarksUpload, saveMarks, setMarksLocked, type MarksUser } from "./marks";
import { previewSectionUpload, saveSectionUpload, sectionSheets, sectionTemplate } from "./section-marks";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);


beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `MRK ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `mrk-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "পরীক্ষা", nameEn: "Exam School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`mrk-${run}`);
  other = await make(`mrk2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.college = (await db.academicSession.create({ data: { schoolId: S, name: "2026-27", type: "COLLEGE", isCurrent: true, startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30") } })).id;
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.seven = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 10 } })).id;
  id.eight = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 11 } })).id;
  const subject = async (code: string, nameEn: string) => (await db.subject.create({ data: { schoolId: S, code: `${code}`, nameBn: nameEn, nameEn } })).id;
  id.bangla = await subject("X101", "Bangla");
  id.math = await subject("X109", "Math");
  id.science = await subject("X127", "Science");
  await db.classSubject.createMany({ data: [
    { classId: id.six, subjectId: id.bangla, writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, sortOrder: 1 },
    { classId: id.six, subjectId: id.math, writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, sortOrder: 2 },
    { classId: id.seven, subjectId: id.bangla, writtenFull: 100, writtenPass: 33, sortOrder: 1 },
  ] });
  const sec = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "A" } })).id;
  const st = await db.student.create({ data: { schoolId: S, studentCode: "2026-0001", nameBn: "ক", nameEn: "K", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-03") } });
  id.e1 = (await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: id.session, classId: id.six, sectionId: sec, roll: 1 } })).id;
}, 60_000);


afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.mark.deleteMany({ where });
    await db.teacherSubjectAssignment.deleteMany({ where: { section: where } });
    await db.enrollmentSubject.deleteMany({ where });
    await db.examSubject.deleteMany({ where: { exam: where } });
    await db.examClass.deleteMany({ where: { exam: where } });
    await db.exam.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.subject.deleteMany({ where });
    await db.paymentAllocation.deleteMany({ where: { payment: where } });
    await db.payment.deleteMany({ where });
    await db.invoice.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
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
    await db.leaveType.deleteMany({ where });
    await db.feeType.deleteMany({ where });
    await db.group.deleteMany({ where });
    await db.schoolClass.deleteMany({ where });
    await db.schoolSetting.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

const student = async (code: string, roll: number, religion: "ISLAM" | "HINDU" = "ISLAM") => {
  const st = await db.student.create({ data: { schoolId: S, studentCode: code, nameBn: code, nameEn: `S${roll}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion, admissionDate: new Date("2026-01-03") } });
  return (await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: id.session, classId: id.six, sectionId: id.secA, roll } })).id;
};
const adminUser = (): MarksUser => ({ id: id.admin, roles: ["ADMIN"] });
const teacher = (): MarksUser => ({ id: id.teacherUser, roles: ["TEACHER"] });

describe("marks entry", () => {
  beforeAll(async () => {
    id.secA = (await db.section.findFirstOrThrow({ where: { schoolId: S, classId: id.six } })).id;
    id.secB = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "B" } })).id;
    id.e2 = await student("2026-0002", 2);
    id.e3 = await student("2026-0003", 3, "HINDU");
    // a religion subject for Muslims only
    id.islam = (await db.subject.create({ data: { schoolId: S, code: "X111", nameBn: "ইসলাম", nameEn: "Islam", religion: "ISLAM" } })).id;
    await db.classSubject.create({ data: { classId: id.six, subjectId: id.islam, type: "RELIGION", writtenFull: 100, writtenPass: 33, sortOrder: 5 } });
    const r = await createExam(sdb(), S, (() => { const p = parseExamForm({ name: "অর্ধবার্ষিক", type: "HALF_YEARLY", sessionId: String(id.session), startDate: "", endDate: "", classIds: [String(id.six)] }); if (!p.ok) throw new Error("form"); return p.data; })(), id.admin);
    if (!r.ok) throw new Error("exam");
    id.exam = r.id;
    const e = (await getExam(sdb(), id.exam))!;
    id.esBangla = e.subjects.find((s) => s.subject.id === id.bangla)!.id;
    id.esMath = e.subjects.find((s) => s.subject.id === id.math)!.id;
    id.esIslam = e.subjects.find((s) => s.subject.id === id.islam)!.id;
    // a teacher who teaches Bangla in section A only
    const u = await db.user.create({ data: { schoolId: S, email: `t-${run}@x.test`, roles: { create: { role: "TEACHER" } } } });
    id.teacherUser = u.id;
    const staff = await db.staff.create({ data: { schoolId: S, userId: u.id, nameEn: "Teacher", designation: "Assistant Teacher", phone: "01700000001" } });
    await db.teacherSubjectAssignment.create({ data: { sessionId: id.session, sectionId: id.secA, subjectId: id.bangla, staffId: staff.id } });
  });

  it("a teacher sees only their section + subject; the admin sees all", async () => {
    const mine = await myMarkSheets(sdb(), teacher(), id.exam);
    expect(mine?.sheets.map((s) => [s.section, s.subject.nameEn])).toEqual([["A", "Bangla"]]);
    const all = await myMarkSheets(sdb(), adminUser(), id.exam);
    expect(all?.sheets.length).toBe(6); // 2 sections × Bangla, Math, Islam
    expect(await markSheet(sdb(), teacher(), id.exam, id.secA, id.esMath)).toBeNull();
    expect(await markSheet(sdb(), teacher(), id.exam, id.secB, id.esBangla)).toBeNull();
    expect(await myMarkSheets(forSchool(other), adminUser(), id.exam)).toBeNull();
  });

  it("the sheet lists who sits the subject, roll order (religion: only Muslims for Islam)", async () => {
    const bangla = await markSheet(sdb(), teacher(), id.exam, id.secA, id.esBangla);
    expect(bangla?.students.map((s) => s.roll)).toEqual([1, 2, 3]);
    expect(bangla?.examSubject.split).toEqual({ writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, practicalFull: 0, practicalPass: 0 });
    const islam = await markSheet(sdb(), adminUser(), id.exam, id.secA, id.esIslam);
    expect(islam?.students.map((s) => s.roll)).toEqual([1, 2]);
  });

  it("saving: checks every row, absent, an emptied row goes; one audit entry with only the changes", async () => {
    const save = (rows: Record<number, Record<string, unknown>>, user: MarksUser = teacher(), examSubjectId = id.esBangla) => saveMarks(sdb(), S, user, { examId: id.exam, sectionId: id.secA, examSubjectId, rows });
    expect(await save({ [id.e1]: { written: "71" }, [id.e2]: { mcq: "x" } })).toEqual({ ok: false, error: "rows", rows: { [id.e1]: { error: "aboveFull", part: "written" }, [id.e2]: { error: "number", part: "mcq" } } });
    expect(await save({ [id.e1]: { written: "৫০.৫", mcq: "25" }, [id.e2]: { absent: true }, [id.e3]: {} })).toEqual({ ok: true, changed: 2 });
    let sheet = await markSheet(sdb(), teacher(), id.exam, id.secA, id.esBangla);
    expect(sheet?.students.map((s) => s.mark)).toEqual([
      { written: "50.50", mcq: "25.00", practical: null, isAbsent: false },
      { written: null, mcq: null, practical: null, isAbsent: true },
      null,
    ]);
    expect(await save({ [id.e1]: { written: "50.50", mcq: "25" }, [id.e2]: { written: "40" } })).toEqual({ ok: true, changed: 1 });
    expect(await save({ [id.e2]: {} })).toEqual({ ok: true, changed: 1 }); // emptied → removed
    sheet = await markSheet(sdb(), teacher(), id.exam, id.secA, id.esBangla);
    expect(sheet?.students[1].mark).toBeNull();
    const logs = await db.auditLog.findMany({ where: { schoolId: S, action: "MARKS" }, orderBy: { id: "asc" } });
    expect(logs.map((l) => l.after)).toEqual([{ "Roll 1 · K (2026-0001)": "W 50.5 · M 25", "Roll 2 · S2 (2026-0002)": "absent" }, { "Roll 2 · S2 (2026-0002)": "W 40" }, { "Roll 2 · S2 (2026-0002)": "—" }]);
    // not on this teacher's list / not on the sheet
    expect(await save({ [id.e1]: { written: "1" } }, teacher(), id.esMath)).toEqual({ ok: false, error: "notAllowed" });
    expect(await save({ [id.e3]: { written: "1" } }, adminUser(), id.esIslam)).toEqual({ ok: false, error: "student" });
  });

  it("locked marks can't change, for anyone, until unlocked", async () => {
    expect(await setMarksLocked(sdb(), S, id.exam, true, id.admin)).toEqual({ ok: true });
    expect(await saveMarks(sdb(), S, adminUser(), { examId: id.exam, sectionId: id.secA, examSubjectId: id.esBangla, rows: { [id.e1]: { written: "10" } } })).toEqual({ ok: false, error: "locked" });
    expect(await setMarksLocked(sdb(), S, id.exam, false, id.admin)).toEqual({ ok: true });
    expect((await db.auditLog.findMany({ where: { schoolId: S, entity: "Exam", action: { in: ["LOCK", "UNLOCK"] } } })).length).toBe(2);
  });
});

describe("marks from Excel", () => {
  const template = async () => {
    const sheet = (await markSheet(sdb(), teacher(), id.exam, id.secA, id.esBangla))!;
    const L = { studentId: "ID", roll: "R", name: "N", absent: "A", parts: { written: "W", mcq: "M", practical: "P" }, howTo: "", sheet: "S" };
    return marksTemplate({ examId: id.exam, sectionId: id.secA, examSubjectId: id.esBangla, split: sheet.examSubject.split, title: "t", labels: L, students: sheet.students.map((s) => ({ ...s, name: s.nameEn })) });
  };
  const edited = async (change: (ws: ExcelJS.Worksheet) => void) => {
    const wb = new ExcelJS.Workbook();
    const b = await template();
    await wb.xlsx.load(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    change(wb.worksheets[0]);
    return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  };
  const preview = (file: ArrayBuffer, user: MarksUser = teacher(), examSubjectId = id.esBangla) => previewMarksUpload(sdb(), user, { examId: id.exam, sectionId: id.secA, examSubjectId }, file);

  it("shows what would change and every problem by row; nothing is saved yet", async () => {
    // now: roll 1 = W 50.5 · M 25, roll 2 = none, roll 3 = none
    const file = await edited((ws) => {
      ws.getCell("D6").value = 40; // roll 2
      ws.getCell("E6").value = 15;
      ws.getCell("D7").value = 75; // roll 3: above 70
    });
    const p = await preview(file);
    expect(p).toEqual({
      ok: true,
      unchanged: 1,
      changes: [{ enrollmentId: id.e2, roll: 2, nameBn: "2026-0002", nameEn: "S2", studentCode: "2026-0002", before: "—", after: "W 40 · M 15", raw: { absent: false, written: "40", mcq: "15" } }],
      problems: [{ row: 7, column: "D", error: "aboveFull", part: "written", full: 70 }],
    });
    expect((await markSheet(sdb(), teacher(), id.exam, id.secA, id.esBangla))!.students[1].mark).toBeNull();
    // saving the previewed rows goes through the usual rules
    expect(await saveMarks(sdb(), S, teacher(), { examId: id.exam, sectionId: id.secA, examSubjectId: id.esBangla, rows: { [id.e2]: { absent: false, written: "40", mcq: "15" } } })).toEqual({ ok: true, changed: 1 });
  });

  it("refuses another sheet's file, someone else's subject, and a locked exam", async () => {
    const file = await edited(() => {});
    expect(await preview(file, adminUser(), id.esMath)).toEqual({ ok: false, error: "wrongSheet" });
    expect(await preview(file, teacher(), id.esMath)).toEqual({ ok: false, error: "notAllowed" });
    await setMarksLocked(sdb(), S, id.exam, true, id.admin);
    expect(await preview(file)).toEqual({ ok: false, error: "locked" });
    await setMarksLocked(sdb(), S, id.exam, false, id.admin);
  });
});

describe("a whole section's marks in one Excel file", () => {
  const load = async (buf: Buffer | ArrayBuffer) => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf instanceof ArrayBuffer ? buf : (new Uint8Array(buf).buffer as ArrayBuffer));
    return wb;
  };
  const labels = { title: "T", studentId: "Student ID", roll: "Roll", name: "Name", parts: { written: "W", mcq: "M", practical: "P" }, howTo: "how", sheet: "Marks" };

  it("the file: every subject's parts as columns, '—' where a student doesn't take the subject, today's marks filled in", async () => {
    const sheets = (await sectionSheets(sdb(), adminUser(), id.exam, id.secA))!;
    expect(sheets.map((s) => s.examSubject.subject.nameEn)).toEqual(["Bangla", "Math", "Islam"]);
    const ws = (await load(await sectionTemplate(id.exam, id.secA, sheets, labels, false))).worksheets[0];
    expect(ws.getCell(2, 1).value).toBe(`MARKSEC-${id.exam}-${id.secA}`);
    expect([4, 5, 6, 7, 8].map((c) => ws.getCell(3, c).value)).toEqual([`${id.esBangla}:written`, `${id.esBangla}:mcq`, `${id.esMath}:written`, `${id.esMath}:mcq`, `${id.esIslam}:written`]);
    const hindu = [...Array(ws.rowCount).keys()].map((i) => ws.getRow(i + 1)).find((r) => r.getCell(1).value === "2026-0003")!;
    expect(hindu.getCell(8).value).toBe("—"); // Islam: Muslims only
    // a teacher's file has only their subjects
    expect((await sectionSheets(sdb(), teacher(), id.exam, id.secA))!.map((s) => s.examSubject.subject.nameEn)).toEqual(["Bangla"]);
    expect(await sectionSheets(sdb(), teacher(), id.exam, id.secB)).toBeNull();
  });

  it("upload: checked first (row, cell, subject), then saved subject by subject through the usual rules", async () => {
    const sheets = (await sectionSheets(sdb(), adminUser(), id.exam, id.secA))!;
    const wb = await load(await sectionTemplate(id.exam, id.secA, sheets, labels, false));
    const ws = wb.worksheets[0];
    const rowOf = (code: string) => [...Array(ws.rowCount).keys()].map((i) => ws.getRow(i + 1)).find((r) => r.getCell(1).value === code)!;
    const fill = (code: string, values: Record<number, string | number | null>) => {
      const r = rowOf(code);
      for (const [c, v] of Object.entries(values)) r.getCell(Number(c)).value = v;
    };
    fill("2026-0002", { 4: 55, 5: 25, 6: 60, 7: 28, 8: 81.5 });
    fill("2026-0003", { 4: "A", 5: null, 6: 71, 7: 20, 8: 50 }); // Math written above 70; Islam not his subject
    const bad = await previewSectionUpload(sdb(), adminUser(), id.exam, id.secA, (await wb.xlsx.writeBuffer()) as ArrayBuffer);
    if (!bad.ok) throw new Error(bad.error);
    expect(bad.problems.map((p) => [p.column, p.subject, p.error])).toEqual([["F", "X109", "aboveFull"], ["H", "X111", "notSitting"]]);
    expect((await saveSectionUpload(sdb(), S, adminUser(), id.exam, id.secA, (await wb.xlsx.writeBuffer()) as ArrayBuffer)).ok).toBe(false); // nothing saved with problems

    fill("2026-0003", { 6: 70, 8: "—" });
    const file = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const good = await previewSectionUpload(sdb(), adminUser(), id.exam, id.secA, file);
    if (!good.ok) throw new Error(good.error);
    expect(good.problems).toEqual([]);
    const saved = await saveSectionUpload(sdb(), S, adminUser(), id.exam, id.secA, file);
    expect(saved).toMatchObject({ ok: true });
    const mark = async (es: number, e: number) => (await markSheet(sdb(), adminUser(), id.exam, id.secA, es))!.students.find((x) => x.enrollmentId === e)?.mark;
    expect(await mark(id.esBangla, id.e2)).toEqual({ written: "55.00", mcq: "25.00", practical: null, isAbsent: false });
    expect(await mark(id.esIslam, id.e2)).toEqual({ written: "81.50", mcq: null, practical: null, isAbsent: false });
    expect(await mark(id.esBangla, id.e3)).toEqual({ written: null, mcq: null, practical: null, isAbsent: true });
    expect(await mark(id.esMath, id.e3)).toEqual({ written: "70.00", mcq: "20.00", practical: null, isAbsent: false });
    // the same file again: nothing new
    const again = await previewSectionUpload(sdb(), adminUser(), id.exam, id.secA, file);
    expect(again.ok && again.changes.length).toBe(0);
    // another section's or exam's file is refused; a locked exam too
    expect(await previewSectionUpload(sdb(), adminUser(), id.exam, id.secB, file)).toEqual({ ok: false, error: "wrongSheet" });
    await setMarksLocked(sdb(), S, id.exam, true, id.admin);
    expect(await previewSectionUpload(sdb(), adminUser(), id.exam, id.secA, file)).toEqual({ ok: false, error: "locked" });
    await setMarksLocked(sdb(), S, id.exam, false, id.admin);
  });
});
