// Result lists as PDF (US-7.6, T4.11):
//   tabulation  A4 landscape: a row per student, a column per subject (marks + grade)
//   merit       A4 portrait: passed students by merit
//   meritAll    A4 portrait: everyone by merit, the passed then the failed, with the result
//   failed      A4 portrait: failed students by merit, and their failed subjects
// Long lists run over several pages; the table head repeats on every page.
// Not visible yet (not published / time not come) → "খসড়া / DRAFT" in the heading.
import "server-only";
import type { SheetData } from "@/server/results/sheets-data";
import type { SheetKind } from "@/server/results/sheets";
import { html, trusted, type SafeHtml } from "../html";

export type ResultSheetLabels = {
  titles: Record<SheetKind, string>;
  finalResult: string; session: string; section: string; allSections: string; draft: string;
  sl: string; roll: string; student: string; studentId: string; total: string; gpa: string; grade: string; result: string;
  merit: string; sectionMerit: string; passed: string; failed: string; failedIn: string; absent: string; missing: string; fourth: string; notCounted: string;
  count: string; // already filled: "৩২ জন"
  classTeacher: string; headTeacher: string; printed: string; eiin: string; none: string;
};

type Options = {
  kind: SheetKind;
  data: SheetData;
  labels: ResultSheetLabels;
  bn: boolean;
  fontCss: string;
  number: (n: number) => string;
  fixed2: (n: number) => string;
  printed: string; // formatted now
};

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
.head { display: flex; gap: 3mm; align-items: center; justify-content: center; text-align: center; border-bottom: 0.4mm solid #1e3a8a; padding-bottom: 2mm; }
.head img { width: 13mm; height: 13mm; object-fit: contain; }
.head .school { font-size: 14pt; font-weight: 700; color: #1e3a8a; line-height: 1.15; }
.head .meta { font-size: 8pt; color: #444; }
.title { text-align: center; margin-top: 2mm; font-size: 11.5pt; font-weight: 700; }
.sub { text-align: center; font-size: 9pt; color: #333; }
.sub .draft { color: #b91c1c; font-weight: 700; border: 0.3mm solid #b91c1c; border-radius: 1mm; padding: 0 2mm; margin-left: 2mm; }
.list { margin-top: 3mm; }
.list th { background: #e8edf8; color: #1e3a8a; font-weight: 600; border: 0.2mm solid #c7d2ea; padding: 0.8mm 1mm; line-height: 1.15; }
.list td { border: 0.2mm solid #d4d4d4; padding: 0.6mm 1mm; vertical-align: middle; }
.c { text-align: center; }
.num { text-align: center; font-variant-numeric: tabular-nums; white-space: nowrap; }
.name { text-align: left; }
.name small { color: #666; font-size: 0.85em; font-family: monospace; }
.f { color: #b91c1c; }
.code { font-family: monospace; font-weight: 400; font-size: 0.9em; }
.empty { text-align: center; padding: 8mm; color: #666; }
.signs { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 14mm; font-size: 8.5pt; page-break-inside: avoid; }
.signs > div { width: 45mm; text-align: center; }
.signs img { height: 10mm; max-width: 40mm; object-fit: contain; display: block; margin: 0 auto -1mm; }
.signs .line { border-top: 0.25mm solid #444; padding-top: 0.6mm; }
.foot { margin-top: 2mm; font-size: 7.5pt; color: #777; text-align: right; }
`;
const PAGE = {
  tabulation: `@page { size: A4 landscape; margin: 8mm 8mm 9mm; } body { font-size: 7.5pt; } .list td.cell { padding: 0.4mm 0.6mm; } .cell b { font-weight: 600; } .cell span { display: block; font-size: 0.85em; }`,
  merit: `@page { size: A4 portrait; margin: 11mm 12mm; } body { font-size: 9.5pt; }`,
  failed: `@page { size: A4 portrait; margin: 11mm 12mm; } body { font-size: 9.5pt; }`,
  meritAll: `@page { size: A4 portrait; margin: 11mm 12mm; } body { font-size: 9.5pt; }`,
};

function heading(o: Options): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const b = d.d.batch;
  const meta = [d.school.address, d.school.eiin ? `${l.eiin}: ${d.school.eiin}` : null].filter(Boolean).join(" · ");
  return html`
<div class="head">
  ${d.school.logo ? html`<img src="${d.school.logo}" alt="">` : null}
  <div><div class="school">${name(d.school)}</div><div class="meta">${meta}</div></div>
</div>
<div class="title">${l.titles[o.kind]}</div>
<div class="sub">${name(b.class)} · ${b.kind === "FINAL" ? l.finalResult : b.exam?.name} · ${l.session} ${b.session.name} · ${l.section}: ${d.section ?? l.allSections} · ${l.count}${d.draft ? html`<span class="draft">${l.draft}</span>` : null}</div>`;
}

function tabulationTable(o: Options): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const t = d.tabulation;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  if (t.rows.length === 0) return html`<p class="empty">${l.none}</p>`;
  return html`<table class="list">
<thead><tr>
  <th>${l.roll}</th><th class="name">${l.student}</th>
  ${t.subjects.map((s) => html`<th>${name(s)}<br><span class="code">${s.code}</span>${s.extra ? html`<br><span class="code">(${l.notCounted})</span>` : null}</th>`)}
  <th>${l.total}</th><th>${l.gpa}</th><th>${l.grade}</th><th>${l.result}</th><th>${l.merit}</th>
</tr></thead>
<tbody>
${t.rows.map(
  (r) => html`<tr>
  <td class="num">${d.section ? null : html`${r.section}-`}${o.number(r.roll)}</td>
  <td class="name">${name(r)}<br><small>${r.studentCode}</small></td>
  ${r.cells.map((c) =>
    c === null
      ? html`<td class="c">—</td>`
      : html`<td class="num cell${c.failed ? " f" : ""}">${c.absent ? l.absent : c.missing ? l.missing : html`<b>${o.number(c.obtained)}</b>`}<span>${c.letter}${c.fourth ? ` (${l.fourth})` : ""}</span></td>`,
  )}
  <td class="num">${o.number(r.total)}</td>
  <td class="num">${r.graded ? o.fixed2(r.gpa) : "—"}</td>
  <td class="c${r.passed ? "" : " f"}">${r.letter}</td>
  <td class="c${r.passed ? "" : " f"}">${r.passed ? l.passed : l.failed}</td>
  <td class="num">${r.merit ? o.number(r.merit) : "—"}</td>
</tr>`,
)}
</tbody></table>`;
}

function meritTable(o: Options, list: "merit" | "meritAll"): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const all = list === "meritAll";
  if (d[list].length === 0) return html`<p class="empty">${l.none}</p>`;
  return html`<table class="list">
<thead><tr><th>${l.merit}</th><th>${l.sectionMerit}</th><th class="name">${l.student}</th><th>${l.studentId}</th><th>${l.section}</th><th>${l.roll}</th><th>${l.total}</th><th>${l.gpa}</th><th>${l.grade}</th>${all ? html`<th>${l.result}</th>` : null}</tr></thead>
<tbody>
${d[list].map((r) => html`<tr><td class="num"><b>${r.merit ? o.number(r.merit) : "—"}</b></td><td class="num">${r.sectionMerit ? o.number(r.sectionMerit) : "—"}</td><td class="name">${name(r)}</td><td class="c code">${r.studentCode}</td><td class="c">${r.section}</td><td class="num">${o.number(r.roll)}</td><td class="num">${o.number(r.total)}</td><td class="num">${r.graded ? o.fixed2(r.gpa) : "—"}</td><td class="c${r.passed ? "" : " f"}">${r.letter}</td>${all ? html`<td class="c${r.passed ? "" : " f"}">${r.passed ? l.passed : `${l.failed} (${o.number(r.failedCount)})`}</td>` : null}</tr>`)}
</tbody></table>`;
}

function failedTable(o: Options): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  if (d.failed.length === 0) return html`<p class="empty">${l.none}</p>`;
  return html`<table class="list">
<thead><tr><th>${l.merit}</th><th>${l.sectionMerit}</th><th>${l.section}</th><th>${l.roll}</th><th class="name">${l.student}</th><th>${l.studentId}</th><th>${l.total}</th><th class="name">${l.failedIn}</th></tr></thead>
<tbody>
${d.failed.map((r) => html`<tr><td class="num"><b>${r.merit ? o.number(r.merit) : "—"}</b></td><td class="num">${r.sectionMerit ? o.number(r.sectionMerit) : "—"}</td><td class="c">${r.section}</td><td class="num">${o.number(r.roll)}</td><td class="name">${name(r)}</td><td class="c code">${r.studentCode}</td><td class="num">${o.number(r.total)}</td><td class="name f">${r.subjects.map((s, j) => html`${j ? ", " : ""}${name(s)}${s.absent ? ` (${l.absent})` : s.missing ? ` (${l.missing})` : ""}`)} (${o.number(r.failedCount)})</td></tr>`)}
</tbody></table>`;
}

export function resultSheetHtml(o: Options): string {
  const body = o.kind === "tabulation" ? tabulationTable(o) : o.kind === "failed" ? failedTable(o) : meritTable(o, o.kind);
  return html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS + PAGE[o.kind])}</style></head>
<body>
${heading(o)}
${body}
<div class="signs">
  <div><div class="line">${o.labels.classTeacher}</div></div>
  <div>${o.data.school.signature ? html`<img src="${o.data.school.signature}" alt="">` : null}<div class="line">${o.labels.headTeacher}</div></div>
</div>
<p class="foot">${o.labels.printed}: ${o.printed}</p>
</body></html>`.value;
}
