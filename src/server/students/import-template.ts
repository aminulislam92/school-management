// The file a school fills in to bring its students in (see ./import.ts): an Excel sheet with the
// columns in order, the mobile / birth registration / roll columns kept as text (Excel would drop
// a mobile's 0 and turn a 17-digit number into 2.01E+16), drop-down lists for the words the app
// must recognise (this school's classes and groups, gender, religion, whose mobile, blood group),
// and a second sheet saying how to fill it in. Or the same columns as a CSV (UTF-8 with BOM, so
// Excel shows Bangla).
import "server-only";
import ExcelJS from "exceljs";
import type { SchoolDb } from "@/server/db/school-db";
import { IMPORT_COLUMNS, MAX_IMPORT_ROWS } from "@/server/services/student-import";

const header = (bn: boolean) => IMPORT_COLUMNS.map((c) => `${bn ? c.bn : c.en}${c.required ? "*" : ""}`);

export function importTemplateCsv(bn: boolean): Buffer {
  const line = header(bn).map((h) => (/[",]/.test(h) ? `"${h.replace(/"/g, '""')}"` : h)).join(",");
  return Buffer.from(`﻿${line}\r\n`, "utf8");
}

const col = (key: (typeof IMPORT_COLUMNS)[number]["key"]) => IMPORT_COLUMNS.findIndex((c) => c.key === key) + 1;
const letter = (n: number) => String.fromCharCode(64 + n); // fewer than 27 columns

export async function importTemplateXlsx(sdb: SchoolDb, bn: boolean, howTo: string[]): Promise<Buffer> {
  const [classes, groups] = await Promise.all([
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { nameBn: true, nameEn: true } }),
    sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { nameBn: true, nameEn: true } }),
  ]);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(bn ? "শিক্ষার্থী" : "Students", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = header(bn).map((h, i) => ({ header: h, width: Math.max(12, Math.min(34, h.length + 6)), style: { numFmt: "@" }, key: String(i) }));
  const top = ws.getRow(1);
  top.font = { bold: true, color: { argb: "FFFFFFFF" } };
  top.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
  top.alignment = { vertical: "middle", wrapText: true };
  top.height = 30;

  const last = MAX_IMPORT_ROWS + 1;
  const list = (key: (typeof IMPORT_COLUMNS)[number]["key"], values: string[]) => {
    const csv = values.join(",");
    if (!values.length || csv.length > 250) return; // Excel's limit for a list typed in place
    const c = letter(col(key));
    // a range at once (exceljs has it, its types don't): one rule instead of a thousand
    (ws as unknown as { dataValidations: { add(range: string, v: ExcelJS.DataValidation): void } }).dataValidations.add(`${c}2:${c}${last}`, { type: "list", allowBlank: true, formulae: [`"${csv}"`], showErrorMessage: false });
  };
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn).replace(/[",]/g, " ");
  list("class", classes.map(name));
  list("group", groups.map(name));
  list("gender", bn ? ["ছেলে", "মেয়ে", "অন্যান্য"] : ["Male", "Female", "Other"]);
  list("religion", bn ? ["ইসলাম", "হিন্দু", "বৌদ্ধ", "খ্রিস্টান", "অন্যান্য"] : ["Islam", "Hindu", "Buddhist", "Christian", "Other"]);
  list("phoneOf", bn ? ["পিতা", "মাতা", "অন্য"] : ["Father", "Mother", "Other"]);
  list("bloodGroup", ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]);

  const help = wb.addWorksheet(bn ? "নির্দেশনা" : "How to fill in");
  help.getColumn(1).width = 110;
  howTo.forEach((line, i) => {
    const cell = help.getCell(i + 1, 1);
    cell.value = line;
    cell.alignment = { wrapText: true, vertical: "top" };
    if (i === 0) cell.font = { bold: true, size: 13 };
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
