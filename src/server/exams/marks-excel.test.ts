import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { withPass } from "@/server/services/marks-split";
import { marksTemplate, partColumn, readMarksWorkbook, sheetCode, type TemplateInput } from "./marks-excel";

const split = withPass({ writtenFull: 70, mcqFull: 30, practicalFull: 0 });
const input: TemplateInput = {
  examId: 42, sectionId: 7, examSubjectId: 77, split, title: "অর্ধবার্ষিক · ষষ্ঠ (A) · বাংলা",
  labels: { studentId: "Student ID", roll: "রোল", name: "নাম", absent: "অনুপস্থিত", parts: { written: "লিখিত", mcq: "বহুনির্বাচনী", practical: "ব্যবহারিক" }, howTo: "…", sheet: "নম্বর" },
  students: [
    { studentCode: "2026-0001", roll: 1, name: "রহিম", mark: { written: "50.50", mcq: "25.00", practical: null, isAbsent: false } },
    { studentCode: "2026-0002", roll: 2, name: "করিম", mark: null },
    { studentCode: "2026-0003", roll: 3, name: "সুমাইয়া", mark: { written: null, mcq: null, practical: null, isAbsent: true } },
  ],
};
const toAB = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const expected = { examId: 42, sectionId: 7, examSubjectId: 77, split };
const codes = ["2026-0001", "2026-0002", "2026-0003"];

async function edit(change: (ws: ExcelJS.Worksheet) => void) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(toAB(await marksTemplate(input)));
  change(wb.worksheets[0]);
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

describe("marks Excel", () => {
  it("the template: code, header with full marks, marks entered so far, Student ID as text", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toAB(await marksTemplate(input)));
    const ws = wb.worksheets[0];
    expect(ws.getCell("A2").value).toBe("MARKS-42-7-77-WM");
    expect(ws.getRow(4).values).toEqual([undefined, "Student ID", "রোল", "নাম", "লিখিত (70)", "বহুনির্বাচনী (30)", "অনুপস্থিত"]);
    expect(ws.getRow(5).values).toEqual([undefined, "2026-0001", 1, "রহিম", 50.5, 25]);
    expect(ws.getRow(7).getCell(6).value).toBe("A");
    expect(ws.getCell("D5").dataValidation).toMatchObject({ type: "decimal", formulae: [0, 70] });
    expect([sheetCode(1, 2, 3, withPass({ writtenFull: 50, mcqFull: 25, practicalFull: 25 })), partColumn(split, "mcq")]).toEqual(["MARKS-1-2-3-WMP", "E"]);
  });

  it("reading back: typed marks, Bangla digits, absent written many ways; an empty row changes nothing", async () => {
    const file = await edit((ws) => {
      ws.getCell("D6").value = "৪৫.৫";
      ws.getCell("E6").value = 20;
      ws.getCell("F7").value = "অনুপস্থিত";
      ws.getCell("D5").value = null;
      ws.getCell("E5").value = null;
    });
    const r = await readMarksWorkbook(file, expected, codes);
    expect(r).toEqual({ ok: true, problems: [], rows: new Map([["2026-0002", { raw: { absent: false, written: "45.5", mcq: "20" }, row: 6 }], ["2026-0003", { raw: { absent: true, written: "", mcq: "" }, row: 7 }]]) });
  });

  it("problems by row: an unknown or repeated student, absent with marks", async () => {
    const file = await edit((ws) => {
      ws.getCell("F5").value = "A"; // row 5 still has marks
      ws.addRow(["2026-0999", 9, "x", 10]);
      ws.addRow(["2026-0002", 2, "করিম", 10]);
      ws.addRow(["2026-0002", 2, "করিম", 11]);
    });
    const r = await readMarksWorkbook(file, expected, codes);
    expect(r.ok && r.problems).toEqual([{ row: 5, error: "absentWithMarks" }, { row: 8, column: "A", error: "unknownStudent" }, { row: 10, column: "A", error: "duplicate" }]);
  });

  it("refuses a file for another sheet, an old file after the parts changed, and things that aren't Excel", async () => {
    const ab = toAB(await marksTemplate(input));
    expect(await readMarksWorkbook(ab, { ...expected, sectionId: 8 }, codes)).toEqual({ ok: false, error: "wrongSheet" });
    expect(await readMarksWorkbook(ab, { ...expected, split: withPass({ writtenFull: 100, mcqFull: 0, practicalFull: 0 }) }, codes)).toEqual({ ok: false, error: "partsChanged" });
    expect(await readMarksWorkbook(new TextEncoder().encode("not a zip").buffer as ArrayBuffer, expected, codes)).toEqual({ ok: false, error: "notExcel" });
    expect(await readMarksWorkbook(new ArrayBuffer(600 * 1024), expected, codes)).toEqual({ ok: false, error: "tooBig" });
  });
});
