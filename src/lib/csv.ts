// CSV in and out, as Excel and Google Sheets write it: commas, "quoted, fields", "" for a quote
// inside quotes, line breaks inside quotes, CRLF or LF, and a UTF-8 BOM at the start.
// No database, no Node APIs: the browser uses it too.

/** Rows of cells. Blank lines are dropped; cells are not trimmed (the caller decides). */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

const quote = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** A CSV file's text, with a BOM so Excel opens Bangla as UTF-8. */
export const toCsv = (rows: readonly (readonly string[])[]) => "﻿" + rows.map((r) => r.map(quote).join(",")).join("\r\n") + "\r\n";

/** A file saved in Excel's old "ANSI" encoding loses Bangla: the browser reads it as "�". */
export const looksMisencoded = (text: string) => text.includes("�");
