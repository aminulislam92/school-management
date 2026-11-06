// Any list as a PDF (US-10.2, T5.19): the same title, lines and table as its Excel file.
// A4, landscape when the table is wide; the head row repeats on every page, rows never
// split across pages, and the foot of each page says when it was made.
import "server-only";
import type { XlsxCell, XlsxInput } from "@/server/export/xlsx";
import { html } from "../html";

type Options = {
  table: XlsxInput;
  fontCss: string;
  number: (n: number) => string; // locale digits (৳ amounts come in as numbers too)
  date: (d: Date) => string;
};

/** Wide tables (by Excel column widths) go landscape. */
export const isWide = (t: XlsxInput) => t.columns.reduce((s, c) => s + c.width, 0) > 120;

export function tableHtml({ table, fontCss, number, date }: Options): string {
  const wide = isWide(table);
  const cell = (v: XlsxCell, kind: string | undefined) => {
    if (v === null || v === "") return "";
    if (v instanceof Date) return date(v);
    if (typeof v === "number") return kind === "text" ? String(v) : number(v);
    return v;
  };
  const right = (kind: string | undefined) => (kind === "number" ? "num" : kind === "date" ? "mid" : "");
  const total = table.columns.reduce((s, c) => s + c.width, 0);

  const page = html`<!doctype html>
<html><head><meta charset="utf-8"><style>
${fontCss}
@page { size: A4 ${wide ? "landscape" : "portrait"}; margin: 10mm 9mm 11mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Hind Siliguri", sans-serif; font-size: ${table.columns.length > 9 ? "7.5pt" : "8.5pt"}; color: #111; }
h1 { font-size: 13pt; margin: 0 0 1mm; font-weight: 700; }
p.sub { margin: 0; color: #555; }
table { width: 100%; border-collapse: collapse; margin-top: 3mm; table-layout: fixed; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th { background: #efefef; font-weight: 600; text-align: left; }
th, td { border: 0.6pt solid #bbb; padding: 0.8mm 1.2mm; vertical-align: top; overflow-wrap: anywhere; }
td.num, th.num { text-align: right; }
td.mid, th.mid { text-align: center; }
tbody tr:nth-child(even) td { background: #fafafa; }
.empty { margin-top: 6mm; color: #555; }
</style></head><body>
<h1>${table.title}</h1>
${table.subtitle?.map((line) => html`<p class="sub">${line}</p>`)}
${table.rows.length === 0
  ? html`<p class="empty">—</p>`
  : html`<table>
<colgroup>${table.columns.map((c) => html`<col style="width:${((c.width / total) * 100).toFixed(2)}%">`)}</colgroup>
<thead><tr>${table.columns.map((c) => html`<th class="${right(c.kind)}">${c.header}</th>`)}</tr></thead>
<tbody>${table.rows.map((r) => html`<tr>${table.columns.map((c, i) => html`<td class="${right(c.kind)}">${cell(r[i] ?? null, c.kind)}</td>`)}</tr>`)}</tbody>
</table>`}
</body></html>`;
  return page.value;
}
