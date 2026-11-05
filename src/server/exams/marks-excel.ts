// Marks as an Excel file (US-7.2): a teacher downloads the sheet, fills it in offline, uploads it.
//   row 1  title (exam · class (section) · subject)
//   row 2  a code that ties the file to this exam / section / subject and its parts:
//          MARKS-<examId>-<sectionId>-<examSubjectId>-<parts>, e.g. MARKS-42-1136-77-WM
//   row 3  how to fill it in
//   row 4  the header: Student ID · Roll · Name · one column per part (with full marks) · Absent
//   row 5+ one student per row, already holding the marks entered so far
// Reading is strict about the file (wrong code = a file for another sheet, or the subject's
// parts changed since it was downloaded) and lets the usual rules (services/marks.ts) judge
// each mark. A student's row left completely empty changes nothing.
import "server-only";
import ExcelJS from "exceljs";
import { toEnglishDigits } from "@/lib/bangla";
import { MARK_PARTS, type MarkPart, type RawMark } from "@/server/services/marks";
import type { MarksSplit } from "@/server/services/marks-split";

export const MAX_UPLOAD_BYTES = 512 * 1024;
const PART_LETTER: Record<MarkPart, string> = { written: "W", mcq: "M", practical: "P" };
const FIRST_ROW = 5;

export const partsOf = (split: MarksSplit) => MARK_PARTS.filter((p) => split[`${p}Full`] > 0);
export const sheetCode = (examId: number, sectionId: number, examSubjectId: number, split: MarksSplit) =>
  `MARKS-${examId}-${sectionId}-${examSubjectId}-${partsOf(split).map((p) => PART_LETTER[p]).join("")}`;

export type TemplateInput = {
  examId: number; sectionId: number; examSubjectId: number; split: MarksSplit;
  title: string;
  labels: { studentId: string; roll: string; name: string; absent: string; parts: Record<MarkPart, string>; howTo: string; sheet: string };
  students: { studentCode: string; roll: number; name: string; mark: { written: string | null; mcq: string | null; practical: string | null; isAbsent: boolean } | null }[];
};

export async function marksTemplate(o: TemplateInput): Promise<Buffer> {
  const parts = partsOf(o.split);
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = wb.addWorksheet(o.labels.sheet.slice(0, 31));
  ws.addRow([o.title]).font = { bold: true, size: 13 };
  ws.addRow([sheetCode(o.examId, o.sectionId, o.examSubjectId, o.split)]).font = { color: { argb: "FF888888" }, size: 9 };
  ws.addRow([o.labels.howTo]).font = { color: { argb: "FF555555" } };
  const header = ws.addRow([o.labels.studentId, o.labels.roll, o.labels.name, ...parts.map((p) => `${o.labels.parts[p]} (${o.split[`${p}Full`]})`), o.labels.absent]);
  header.font = { bold: true };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFEFEF" } };
  for (const s of o.students) {
    const m = s.mark;
    ws.addRow([s.studentCode, s.roll, s.name, ...parts.map((p) => (m && !m.isAbsent && m[p] !== null ? Number(m[p]) : null)), m?.isAbsent ? "A" : null]);
  }
  ws.getColumn(1).numFmt = "@"; // "2026-0007" stays text
  ws.getColumn(1).width = 13;
  ws.getColumn(2).width = 6;
  ws.getColumn(3).width = 26;
  parts.forEach((p, i) => {
    const col = ws.getColumn(4 + i);
    col.width = 14;
    col.alignment = { horizontal: "center" };
    // Excel itself refuses a number above full marks while typing.
    for (let r = FIRST_ROW; r < FIRST_ROW + o.students.length; r++) {
      ws.getCell(r, 4 + i).dataValidation = { type: "decimal", operator: "between", allowBlank: true, formulae: [0, o.split[`${p}Full`]], showErrorMessage: true, errorTitle: "0 – " + o.split[`${p}Full`], error: `0 – ${o.split[`${p}Full`]}` };
    }
  });
  const absentCol = ws.getColumn(4 + parts.length);
  absentCol.width = 11;
  absentCol.alignment = { horizontal: "center" };
  ws.views = [{ state: "frozen", ySplit: 4, xSplit: 3 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export type ReadProblem = { row: number; column?: string; error: "unknownStudent" | "duplicate" | "absentWithMarks" };
export type ReadResult =
  | { ok: true; rows: Map<string, { raw: RawMark; row: number }>; problems: ReadProblem[] }
  | { ok: false; error: "notExcel" | "tooBig" | "wrongSheet" | "partsChanged" | "empty" };

const cellText = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return v;
  if (v instanceof Date) return "";
  if (typeof v === "object" && "richText" in v) return v.richText.map((x) => x.text).join("");
  if (typeof v === "object" && "result" in v) return cellText(v.result as ExcelJS.CellValue); // a formula: its value
  if (typeof v === "object" && "text" in v) return String(v.text);
  return String(v);
};
const ABSENT = new Set(["a", "ab", "absent", "অ", "অনু", "অনুপস্থিত"]);

/** The uploaded file → typed rows by Student ID (still to be checked by parseMarkRow). */
export async function readMarksWorkbook(
  file: ArrayBuffer, expected: { examId: number; sectionId: number; examSubjectId: number; split: MarksSplit }, studentCodes: readonly string[],
): Promise<ReadResult> {
  if (file.byteLength > MAX_UPLOAD_BYTES) return { ok: false, error: "tooBig" };
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(file);
  } catch {
    return { ok: false, error: "notExcel" };
  }
  const ws = wb.worksheets[0];
  if (!ws) return { ok: false, error: "notExcel" };
  const code = cellText(ws.getCell(2, 1).value).trim();
  const want = sheetCode(expected.examId, expected.sectionId, expected.examSubjectId, expected.split);
  if (!code.startsWith(`MARKS-${expected.examId}-${expected.sectionId}-${expected.examSubjectId}-`)) return { ok: false, error: "wrongSheet" };
  if (code !== want) return { ok: false, error: "partsChanged" };

  const parts = partsOf(expected.split);
  const known = new Set(studentCodes);
  const rows = new Map<string, { raw: RawMark; row: number }>();
  const problems: ReadProblem[] = [];
  for (let r = FIRST_ROW; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const id = toEnglishDigits(cellText(row.getCell(1).value)).trim();
    const values = parts.map((_, i) => toEnglishDigits(cellText(row.getCell(4 + i).value)).trim());
    const absentText = cellText(row.getCell(4 + parts.length).value).trim().toLowerCase();
    if (!id && values.every((v) => v === "") && !absentText) continue; // a blank line
    if (!known.has(id)) {
      problems.push({ row: r, column: "A", error: "unknownStudent" });
      continue;
    }
    if (rows.has(id)) {
      problems.push({ row: r, column: "A", error: "duplicate" });
      continue;
    }
    if (values.every((v) => v === "") && !absentText) continue; // nothing given: leave this student as is
    const absent = ABSENT.has(absentText) || absentText === "1" || absentText === "yes" || absentText === "হ্যাঁ";
    if (absent && values.some((v) => v !== "")) {
      problems.push({ row: r, error: "absentWithMarks" });
      continue;
    }
    const raw: RawMark = { absent };
    parts.forEach((p, i) => (raw[p] = values[i]));
    rows.set(id, { raw, row: r });
  }
  if (rows.size === 0 && problems.length === 0) return { ok: false, error: "empty" };
  return { ok: true, rows, problems };
}

/** Excel column letter of a part in the template (for "row 7, column D"). */
export const partColumn = (split: MarksSplit, part: MarkPart) => String.fromCharCode(68 + partsOf(split).indexOf(part)); // D, E, F
