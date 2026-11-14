// The subject list as a PDF: A4 landscape, the school and what the list shows on top, a row per
// student and a column per subject (✓ main, ৪র্থ the 4th), religion, problems in red, the totals.
// The head row repeats on every page; a row never splits across pages.
import "server-only";
import type { SubjectTable } from "@/server/students/subject-list";
import { html, trusted } from "../html";

export type SubjectListLabels = {
  title: string; section: string; roll: string; studentId: string; student: string; religion: string; problems: string; total: string; fourth: string;
  fourthN: (n: number) => string; legend: string; made: string;
};

type Options = {
  data: SubjectTable;
  school: { nameBn: string; nameEn: string; address: string };
  heading: string; // "নবম শ্রেণি · ক · বিজ্ঞান"
  labels: SubjectListLabels;
  problemText: (p: SubjectTable["students"][number]["problems"][number]) => string;
  bn: boolean;
  fontCss: string;
  number: (n: number) => string;
};

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 landscape; margin: 10mm 8mm 12mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 7.5pt; line-height: 1.25; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.top { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 0.4mm solid #1e3a8a; padding-bottom: 1.5mm; margin-bottom: 2mm; }
.top .school { font-size: 13pt; font-weight: 700; color: #1e3a8a; }
.top .meta { font-size: 7.5pt; color: #555; }
.top h1 { font-size: 11pt; text-align: right; }
.top h2 { font-size: 9pt; font-weight: 600; text-align: right; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
th, td { border: 0.2mm solid #c9ced6; padding: 0.6mm 1mm; }
th { background: #eef1f6; font-weight: 600; vertical-align: bottom; }
th.s { width: 8mm; text-align: center; }
th.roll { width: 9mm; } th.who { width: 48mm; text-align: left; } th.rel { width: 26mm; } th.sec { width: 12mm; }
th.s .c { display: block; font-family: monospace; font-weight: 400; color: #555; }
th.s .n { display: block; font-size: 6.3pt; line-height: 1.1; }
th.opt, td.opt { background: #eef6fc; }
td.m { text-align: center; }
td.r { text-align: right; }
td.f { text-align: center; font-weight: 700; font-size: 6.8pt; }
td.p { color: #b42318; font-size: 6.8pt; }
tr.bad td { background: #fdecec; }
tfoot td { background: #f4f5f7; font-weight: 700; text-align: center; }
tfoot td .k { display: block; font-weight: 400; color: #555; }
.legend { margin-top: 2mm; color: #555; }
`;

export function subjectListHtml(o: Options): string {
  const { data: d, labels: l, bn } = o;
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const opt = (type: string) => (type === "OPTIONAL" ? " opt" : "");
  const rows = d.students.map((s) => html`
<tr class="${s.problems.length ? "bad" : ""}">
  ${d.manySections ? html`<td>${s.section}</td>` : null}
  <td class="r">${o.number(s.roll)}</td>
  <td>${name(s)}<br><span style="color:#666">${s.studentCode}${s.group ? ` · ${name(s.group)}` : ""}</span></td>
  ${d.columns.map((c) => {
    const cell = s.cells[c.key];
    return cell?.kind === "fourth" ? html`<td class="f${opt(c.type)}">${l.fourth}</td>` : html`<td class="m${opt(c.type)}">${cell ? "✓" : ""}</td>`;
  })}
  ${d.hasReligion ? html`<td>${s.religion?.kind === "religion" ? name(s.religion) : "—"}</td>` : null}
  <td class="p">${s.problems.map(o.problemText).join(" · ")}</td>
</tr>`);
  return html`<!doctype html>
<html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>
<div class="top">
  <div><div class="school">${name(o.school)}</div><div class="meta">${o.school.address}</div></div>
  <div><h1>${l.title}</h1><h2>${o.heading}</h2><div class="meta" style="text-align:right">${l.made}</div></div>
</div>
<table>
  <thead><tr>
    ${d.manySections ? html`<th class="sec">${l.section}</th>` : null}
    <th class="roll">${l.roll}</th><th class="who">${l.student}</th>
    ${d.columns.map((c) => html`<th class="s${opt(c.type)}"><span class="c">${c.code}</span><span class="n">${name(c)}</span></th>`)}
    ${d.hasReligion ? html`<th class="rel">${l.religion}</th>` : null}
    <th style="text-align:left">${l.problems}</th>
  </tr></thead>
  <tbody>${rows}</tbody>
  <tfoot><tr>
    ${d.manySections ? html`<td></td>` : null}
    <td></td><td style="text-align:left">${l.total}</td>
    ${d.columns.map((c) => {
      const n = d.totals[c.key];
      return html`<td>${o.number(n.main + n.fourth)}${n.fourth ? html`<span class="k">${l.fourthN(n.fourth)}</span>` : null}</td>`;
    })}
    ${d.hasReligion ? html`<td style="text-align:left;font-weight:400">${d.religions.map((r) => `${name(r)} ${o.number(r.n)}`).join(", ")}</td>` : null}
    <td></td>
  </tr></tfoot>
</table>
<p class="legend">${l.legend}</p>
</body></html>`.value;
}
