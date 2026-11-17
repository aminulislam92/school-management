// A whole section's marks in ONE Excel file (a tabulation sheet): every subject of the exam that
// this user may fill in for the section, one column per part (written / MCQ / practical), one row
// per student. Schools keep their marks this way; one file per section instead of one per subject.
//   row 1  title
//   row 2  MARKSEC-<examId>-<sectionId>: ties the file to this exam and section
//   row 3  per column "<examSubjectId>:<part>" (small, grey): which subject part the column is
//   row 4  the header: Student ID · Roll · Name · "বাংলা ১ম পত্র (101) লিখিত/৭০" …
//   row 5+ one student per row, with the marks entered so far; "—" where they don't sit the subject
// "A" (or অ / ab) in any part of a subject = absent in that subject. A cell left empty changes
// nothing for that subject (unlike the page, an empty file can't wipe marks).
// Checking reads everything first; saving goes subject by subject through saveMarks — the same
// rules, permissions, lock and audit as the page.
import "server-only";
import ExcelJS from "exceljs";
import { toEnglishDigits } from "@/lib/bangla";
import type { SchoolDb } from "@/server/db/school-db";
import { markLabel, parseMarkRow, type MarkPart, type RawMark } from "@/server/services/marks";
import { partsOf } from "./marks-excel";
import { markSheet, myMarkSheets, saveMarks, sheetKey, sheetStates, type MarkSheet, type MarksUser } from "./marks";

export const MAX_SECTION_BYTES = 2 * 1024 * 1024;
const FIRST_ROW = 5;
const FIXED = 3; // Student ID, roll, name
const NOT_SITTING = "—";
const ABSENT = new Set(["a", "ab", "absent", "অ", "অনু", "অনুপস্থিত"]);
export const sectionCode = (examId: number, sectionId: number) => `MARKSEC-${examId}-${sectionId}`;

/** Every sheet of the section this user may fill in (an admin: all its subjects). */
export async function sectionSheets(sdb: SchoolDb, user: MarksUser, examId: number, sectionId: number): Promise<MarkSheet[] | null> {
  const list = await myMarkSheets(sdb, user, examId);
  if (!list) return null;
  const mine = list.sheets.filter((s) => s.sectionId === sectionId);
  if (mine.length === 0) return null;
  const sheets: MarkSheet[] = [];
  for (const s of mine) {
    const sheet = await markSheet(sdb, user, examId, sectionId, s.examSubjectId);
    if (sheet) sheets.push(sheet);
  }
  return sheets;
}

type Labels = { title: string; studentId: string; roll: string; name: string; parts: Record<MarkPart, string>; howTo: string; sheet: string };

export async function sectionTemplate(examId: number, sectionId: number, sheets: MarkSheet[], labels: Labels, bn: boolean): Promise<Buffer> {
  const columns = sheets.flatMap((s) => partsOf(s.examSubject.split).map((part) => ({ sheet: s, part })));
  // every student of the section that sits at least one of these subjects (roll order)
  const students = new Map<number, { studentCode: string; roll: number; name: string }>();
  for (const s of sheets) for (const x of s.students) if (!x.left) students.set(x.enrollmentId, { studentCode: x.studentCode, roll: x.roll, name: bn ? x.nameBn : x.nameEn });
  const rows = [...students.entries()].sort((a, b) => a[1].roll - b[1].roll);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(labels.sheet.slice(0, 31));
  ws.addRow([labels.title]).font = { bold: true, size: 13 };
  ws.addRow([sectionCode(examId, sectionId), "", labels.howTo]).font = { color: { argb: "FF888888" }, size: 9 };
  ws.addRow(["", "", "", ...columns.map((c) => `${c.sheet.examSubject.id}:${c.part}`)]).font = { color: { argb: "FFBBBBBB" }, size: 7 };
  const header = ws.addRow([
    labels.studentId, labels.roll, labels.name,
    ...columns.map((c) => `${bn ? c.sheet.examSubject.subject.nameBn : c.sheet.examSubject.subject.nameEn} (${c.sheet.examSubject.subject.code})\n${labels.parts[c.part]}/${c.sheet.examSubject.split[`${c.part}Full`]}`),
  ]);
  header.font = { bold: true };
  header.alignment = { wrapText: true, vertical: "top", horizontal: "center" };
  header.height = 48;
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFEFEF" } };

  for (const [enrollmentId, st] of rows) {
    const values: (string | number | null)[] = [st.studentCode, st.roll, st.name];
    for (const c of columns) {
      const on = c.sheet.students.find((x) => x.enrollmentId === enrollmentId);
      if (!on) values.push(NOT_SITTING);
      else if (on.mark?.isAbsent) values.push("A");
      else values.push(on.mark && on.mark[c.part] !== null ? Number(on.mark[c.part]) : null);
    }
    const row = ws.addRow(values);
    columns.forEach((c, i) => {
      const cell = row.getCell(FIXED + 1 + i);
      if (cell.value === NOT_SITTING) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
        cell.font = { color: { argb: "FF9CA3AF" } };
      }
    });
  }
  ws.getColumn(1).numFmt = "@";
  ws.getColumn(1).width = 13;
  ws.getColumn(2).width = 6;
  ws.getColumn(3).width = 24;
  columns.forEach((_, i) => {
    const col = ws.getColumn(FIXED + 1 + i);
    col.width = 12;
    col.alignment = { horizontal: "center" };
  });
  // a subject's parts side by side: a border after its last part
  let at = FIXED;
  for (const s of sheets) {
    at += partsOf(s.examSubject.split).length;
    for (let r = 4; r < FIRST_ROW + rows.length; r++) ws.getCell(r, at).border = { right: { style: "medium", color: { argb: "FF1E3A8A" } } };
  }
  ws.views = [{ state: "frozen", ySplit: 4, xSplit: FIXED }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const cellText = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return v;
  if (typeof v === "object" && "richText" in v) return v.richText.map((x) => x.text).join("");
  if (typeof v === "object" && "result" in v) return cellText(v.result as ExcelJS.CellValue);
  if (typeof v === "object" && "text" in v) return String(v.text);
  return "";
};

export type SectionProblem = { row: number; column?: string; error: string; subject?: string; part?: MarkPart; full?: number };
export type SectionChange = { examSubjectId: number; enrollmentId: number; before: string; after: string; raw: RawMark };
export type SectionPreview =
  | { ok: false; error: "notAllowed" | "locked" | "closed" | "notExcel" | "tooBig" | "wrongSheet" | "partsChanged" | "empty" }
  | {
      ok: true;
      subjects: { examSubjectId: number; code: string; nameBn: string; nameEn: string; changes: number; unchanged: number }[];
      changes: SectionChange[];
      problems: SectionProblem[];
    };

const letter = (n: number) => {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

/** The uploaded file, checked against today's sheets; nothing saved. */
export async function previewSectionUpload(sdb: SchoolDb, user: MarksUser, examId: number, sectionId: number, file: ArrayBuffer): Promise<SectionPreview> {
  if (file.byteLength > MAX_SECTION_BYTES) return { ok: false, error: "tooBig" };
  const sheets = await sectionSheets(sdb, user, examId, sectionId);
  if (!sheets) return { ok: false, error: "notAllowed" };
  if (sheets[0].exam.marksLocked) return { ok: false, error: "locked" };
  // past the marks deadline, a subject this teacher has no extension for takes no marks
  const states = await sheetStates(sdb, user, sheets[0].exam, sheets.map((s) => ({ sectionId, examSubjectId: s.examSubject.id })), new Date());
  if (![...states.values()].some((x) => x.open)) return { ok: false, error: "closed" };
  const isClosed = (s: MarkSheet) => !states.get(sheetKey(sectionId, s.examSubject.id))?.open;
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(file);
  } catch {
    return { ok: false, error: "notExcel" };
  }
  const ws = wb.worksheets[0];
  if (!ws) return { ok: false, error: "notExcel" };
  if (cellText(ws.getCell(2, 1).value).trim() !== sectionCode(examId, sectionId)) return { ok: false, error: "wrongSheet" };

  // which subject part each column is — every one must still be a part of a subject of this sheet
  const bySheet = new Map(sheets.map((s) => [s.examSubject.id, s]));
  const columns: { col: number; sheet: MarkSheet; part: MarkPart }[] = [];
  for (let c = FIXED + 1; c <= ws.getRow(3).cellCount; c++) {
    const key = cellText(ws.getCell(3, c).value).trim();
    if (!key) continue;
    const m = /^(\d+):(written|mcq|practical)$/.exec(key);
    const sheet = m ? bySheet.get(Number(m[1])) : undefined;
    if (!m || !sheet || !partsOf(sheet.examSubject.split).includes(m[2] as MarkPart)) return { ok: false, error: "partsChanged" };
    columns.push({ col: c, sheet, part: m[2] as MarkPart });
  }
  for (const s of new Set(columns.map((c) => c.sheet))) {
    if (columns.filter((c) => c.sheet === s).length !== partsOf(s.examSubject.split).length) return { ok: false, error: "partsChanged" };
  }

  const problems: SectionProblem[] = [];
  const changes: SectionChange[] = [];
  const unchanged = new Map<number, number>();
  const seen = new Set<string>();
  for (let r = FIRST_ROW; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const code = toEnglishDigits(cellText(row.getCell(1).value)).trim();
    const cells = columns.map((c) => toEnglishDigits(cellText(row.getCell(c.col).value)).trim());
    if (!code && cells.every((v) => v === "" || v === NOT_SITTING)) continue;
    if (!code) {
      problems.push({ row: r, column: "A", error: "unknownStudent" });
      continue;
    }
    if (seen.has(code)) {
      problems.push({ row: r, column: "A", error: "duplicate" });
      continue;
    }
    seen.add(code);
    // one subject at a time: its parts' cells
    for (const s of new Set(columns.map((c) => c.sheet))) {
      const mine = columns.map((c, i) => ({ ...c, value: cells[i] })).filter((c) => c.sheet === s);
      const given = mine.filter((c) => c.value !== "" && c.value !== NOT_SITTING && c.value !== "-");
      if (given.length === 0) continue; // nothing for this subject: left as it is
      const subject = `${s.examSubject.subject.code}`;
      const student = s.students.find((x) => x.studentCode === code);
      if (!student) {
        // a student who doesn't sit this subject (religion, group, electives) — or no such student
        const anywhere = sheets.some((x) => x.students.some((y) => y.studentCode === code));
        problems.push({ row: r, column: anywhere ? letter(given[0].col) : "A", error: anywhere ? "notSitting" : "unknownStudent", subject });
        continue;
      }
      if (student.left) continue;
      const absent = given.some((c) => ABSENT.has(c.value.toLowerCase()));
      if (absent && given.some((c) => !ABSENT.has(c.value.toLowerCase()))) {
        problems.push({ row: r, column: letter(given[0].col), error: "absentWithMarks", subject });
        continue;
      }
      const raw: RawMark = { absent };
      if (!absent) for (const c of mine) raw[c.part] = c.value === NOT_SITTING || c.value === "-" ? "" : c.value;
      const parsed = parseMarkRow(raw, s.examSubject.split);
      if (!parsed.ok) {
        const c = mine.find((x) => x.part === parsed.part)!;
        problems.push({ row: r, column: letter(c.col), error: parsed.error, subject, part: parsed.part, full: s.examSubject.split[`${parsed.part}Full`] });
        continue;
      }
      if (JSON.stringify(parsed.mark) === JSON.stringify(student.mark)) {
        unchanged.set(s.examSubject.id, (unchanged.get(s.examSubject.id) ?? 0) + 1);
        continue;
      }
      if (isClosed(s)) {
        problems.push({ row: r, column: letter(given[0].col), error: "closed", subject });
        continue;
      }
      changes.push({ examSubjectId: s.examSubject.id, enrollmentId: student.enrollmentId, before: markLabel(student.mark), after: markLabel(parsed.mark), raw });
    }
  }
  if (changes.length === 0 && problems.length === 0 && unchanged.size === 0) return { ok: false, error: "empty" };
  return {
    ok: true,
    subjects: sheets.map((s) => ({
      examSubjectId: s.examSubject.id, code: s.examSubject.subject.code, nameBn: s.examSubject.subject.nameBn, nameEn: s.examSubject.subject.nameEn,
      changes: changes.filter((c) => c.examSubjectId === s.examSubject.id).length, unchanged: unchanged.get(s.examSubject.id) ?? 0,
    })),
    changes,
    problems: problems.sort((a, b) => a.row - b.row),
  };
}

/** Check the file again and, when it has no problems, save it subject by subject. */
export async function saveSectionUpload(sdb: SchoolDb, schoolId: number, user: MarksUser, examId: number, sectionId: number, file: ArrayBuffer) {
  const preview = await previewSectionUpload(sdb, user, examId, sectionId, file);
  if (!preview.ok || preview.problems.length > 0) return { ok: false as const, preview };
  let saved = 0;
  for (const s of preview.subjects) {
    const rows = Object.fromEntries(preview.changes.filter((c) => c.examSubjectId === s.examSubjectId).map((c) => [c.enrollmentId, c.raw]));
    if (Object.keys(rows).length === 0) continue;
    const r = await saveMarks(sdb, schoolId, user, { examId, sectionId, examSubjectId: s.examSubjectId, rows });
    if (!r.ok) return { ok: false as const, preview, error: r.error, saved };
    saved += r.changed;
  }
  return { ok: true as const, saved, subjects: preview.subjects.filter((s) => s.changes > 0).length };
}
