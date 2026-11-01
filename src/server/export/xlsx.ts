// One tidy Excel sheet: a title, a line about what's in it, then a table with a
// bold header row that stays on screen while scrolling and has filter arrows.
// Used by every "Excel" button (students now; fees, results and reports later).
//
// Numbers that are really codes (Student ID, phone, birth registration number) must
// be passed as TEXT, or Excel shows 2.01426E+16 and drops the leading 0 of 017...
import "server-only";
import ExcelJS from "exceljs";

export type XlsxColumn = { header: string; width: number; kind?: "text" | "number" | "date" };
export type XlsxCell = string | number | Date | null;

export type XlsxInput = {
  sheetName: string;
  title: string;
  subtitle?: string[];
  columns: XlsxColumn[];
  rows: XlsxCell[][];
};

/** Excel only allows 31 characters and no : \ / ? * [ ] in a sheet name. */
export const safeSheetName = (name: string) => name.replace(/[:\\/?*[\]]/g, " ").slice(0, 31) || "Sheet1";

export async function buildXlsx({ sheetName, title, subtitle = [], columns, rows }: XlsxInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = wb.addWorksheet(safeSheetName(sheetName));

  ws.addRow([title]).font = { bold: true, size: 14 };
  for (const line of subtitle) ws.addRow([line]).font = { color: { argb: "FF555555" } };
  ws.addRow([]);

  const header = ws.addRow(columns.map((c) => c.header));
  header.font = { bold: true };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFEFEF" } };
  header.border = { bottom: { style: "thin" } };
  const headerRow = header.number;

  for (const r of rows) ws.addRow(r);

  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = c.width;
    if (c.kind === "date") col.numFmt = "dd-mm-yyyy";
    if (c.kind === "text") col.numFmt = "@"; // Excel keeps it as typed, even if someone edits it later
    // Text that looks like a number (session "2026") would otherwise sit right next to the roll.
    col.alignment = { horizontal: c.kind === "number" || c.kind === "date" ? "center" : "left", vertical: "top" };
  });
  ws.views = [{ state: "frozen", ySplit: headerRow }];
  ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow + rows.length, column: columns.length } };
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${headerRow}:${headerRow}` };

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Content-Disposition with a plain fallback name and the full UTF-8 one (Bangla school names). */
export function attachmentHeader(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
