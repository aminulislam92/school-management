// The exam routine (T9.2) as a PDF: one row per date (with the weekday), one column per class;
// each cell the subjects that day, with their sitting when it isn't the exam's usual one. Wide
// (more than four classes) → A4 landscape. Subjects still without a date are listed under it.
import "server-only";
import type { ExamRoutine } from "@/server/exams/routine";
import { html, trusted } from "../html";

export type ExamRoutineLabels = {
  title: string; date: string; usual: string; undated: string; irregular: string; head: string; printed: string;
};

type Options = {
  data: ExamRoutine; school: { nameBn: string; nameEn: string }; labels: ExamRoutineLabels; bn: boolean; fontCss: string;
  day: (ymd: string) => string; // "রবিবার, ২ জুন ২০২৬"
  clock: (hhmm: string) => string; // "সকাল ১০:০০"
  printed: string;
};

export const routineIsWide = (data: ExamRoutine) => data.classes.length > 4;

export function examRoutineHtml(o: Options): string {
  const { data: d, labels: l, bn } = o;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const sitting = (s: string | null, e: string | null) => (s && e ? `${o.clock(s)} – ${o.clock(e)}` : "");
  const usual = sitting(d.exam.startTime, d.exam.endTime);
  const wide = routineIsWide(d);
  const css = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 ${wide ? "landscape" : "portrait"}; margin: 10mm 10mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: ${wide ? "8.5pt" : "10pt"}; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.school { text-align: center; font-size: 15pt; font-weight: 700; color: #1e3a8a; }
.title { text-align: center; font-size: 12pt; font-weight: 600; margin-top: 0.5mm; }
.sub { text-align: center; color: #444; margin-top: 0.5mm; }
table { width: 100%; border-collapse: collapse; margin-top: 3mm; table-layout: fixed; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
th { background: #e8edf8; color: #1e3a8a; font-weight: 600; text-align: center; padding: 1mm; border: 0.2mm solid #c7d2ea; }
td { padding: 0.8mm 1.2mm; border: 0.2mm solid #ccc; vertical-align: top; }
td.d { white-space: nowrap; font-weight: 600; width: ${wide ? "30mm" : "38mm"}; }
.s { display: block; }
.s + .s { margin-top: 0.8mm; }
.code { color: #666; font-size: 0.85em; }
.t { display: block; color: #92400e; font-size: 0.85em; }
.irr { color: #92400e; font-size: 0.8em; }
.undated { margin-top: 3mm; font-size: 0.9em; color: #444; }
.sign { margin-top: 14mm; display: flex; justify-content: flex-end; }
.sign span { border-top: 0.2mm solid #333; padding-top: 1mm; min-width: 50mm; text-align: center; }
.foot { margin-top: 2mm; text-align: right; font-size: 7pt; color: #777; }
`;
  const undated = d.classes.filter((c) => d.routine.undated[c.id]?.length);
  return html`<!doctype html>
<html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(css)}</style></head>
<body>
  <div class="school">${name(o.school)}</div>
  <div class="title">${d.exam.name} — ${l.title}</div>
  <div class="sub">${d.exam.session}${usual ? ` · ${l.usual}: ${usual}` : ""}</div>
  <table>
    <thead><tr><th style="width:${wide ? 30 : 38}mm">${l.date}</th>${d.classes.map((c) => html`<th>${name(c)}</th>`)}</tr></thead>
    ${d.routine.dates.map(
      (row) => html`<tr><td class="d">${o.day(row.date)}</td>${d.classes.map(
        (c) => html`<td>${(row.cells[c.id] ?? []).map(
          (it) => html`<span class="s">${name(it)} <span class="code">${it.code}</span>${it.irregularOnly ? html` <span class="irr">(${l.irregular})</span>` : null}${it.own ? html`<span class="t">${sitting(it.start, it.end)}</span>` : null}</span>`,
        )}</td>`,
      )}</tr>`,
    )}
  </table>
  ${undated.length ? html`<p class="undated"><b>${l.undated}:</b> ${undated.map((c, i) => html`${i ? " · " : ""}${name(c)}: ${d.routine.undated[c.id].map((it) => name(it)).join(", ")}`)}</p>` : null}
  <div class="sign"><span>${l.head}</span></div>
  <p class="foot">${l.printed}: ${o.printed}</p>
</body></html>`.value;
}
