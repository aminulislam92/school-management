// The weekly class routine as a PDF (A4 landscape): a section per page — the school's days down,
// the periods across (their times in the header; a break column where the times leave a gap),
// each cell the subject, the teacher and the room — or a teacher's own week (a row per day, their
// periods by time). The head teacher's signature line and the print date at the bottom.
import "server-only";
import type { RoutinePrint, SectionSheet, TeacherSheet } from "@/server/academic/routine-print";
import { html, trusted, type SafeHtml } from "../html";

export type ClassRoutineLabels = {
  title: string; teacherTitle: string; day: string; period: (n: number) => string; break: string;
  shift: { MORNING: string; DAY: string }; classTeacher: string; head: string; printed: string; room: string; free: string;
  days: Record<string, string>;
};

type Options = {
  data: RoutinePrint; school: { nameBn: string; nameEn: string }; labels: ClassRoutineLabels; bn: boolean; fontCss: string;
  time: (hhmm: string) => string; // "৮:০০"
  printed: string;
};

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 landscape; margin: 9mm 10mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 9pt; line-height: 1.25; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet + .sheet { break-before: page; }
.school { text-align: center; font-size: 15pt; font-weight: 700; color: #1e3a8a; }
.title { text-align: center; font-size: 12pt; font-weight: 600; margin-top: 0.5mm; }
.sub { text-align: center; color: #444; margin-top: 0.5mm; }
table { width: 100%; border-collapse: collapse; margin-top: 3mm; table-layout: fixed; }
th { background: #e8edf8; color: #1e3a8a; font-weight: 600; text-align: center; padding: 1.2mm 0.8mm; border: 0.2mm solid #c7d2ea; }
th .t { display: block; font-weight: 400; color: #334155; font-size: 0.85em; }
td { border: 0.2mm solid #bbb; padding: 1.4mm 1mm; text-align: center; vertical-align: middle; height: 17mm; }
td.d { font-weight: 600; background: #f8fafc; width: 22mm; }
th.d { width: 22mm; }
td.brk, th.brk { width: 9mm; background: #fef3c7; color: #92400e; font-size: 0.85em; padding: 0; }
td.brk span { writing-mode: vertical-rl; transform: rotate(180deg); }
.s { font-weight: 600; display: block; }
.tc { display: block; color: #333; font-size: 0.85em; margin-top: 0.5mm; }
.rm { display: block; color: #6b7280; font-size: 0.8em; }
.free { color: #aaa; }
.list td { text-align: left; height: auto; padding: 1.6mm 2mm; }
.list .p { display: inline-block; margin: 0.6mm 3mm 0.6mm 0; padding: 0.6mm 1.6mm; border: 0.2mm solid #c7d2ea; border-radius: 1mm; background: #f8fafc; }
.list .p b { color: #1e3a8a; }
.sign { margin-top: 12mm; display: flex; justify-content: space-between; align-items: flex-end; }
.sign span { border-top: 0.2mm solid #333; padding-top: 1mm; min-width: 50mm; text-align: center; }
.foot { font-size: 7pt; color: #777; }
`;

export function classRoutineHtml(o: Options): string {
  const { labels: l, bn } = o;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const head = html`<div class="school">${name(o.school)}</div>`;
  const foot = html`<div class="sign"><div class="foot">${l.printed}: ${o.printed}</div><span>${l.head}</span></div>`;

  const section = (s: SectionSheet): SafeHtml => {
    // columns: the periods, with a break column wherever a period starts after the previous one ended
    const cols: ({ kind: "p"; periodNo: number; start: string; end: string } | { kind: "b" })[] = [];
    s.periods.forEach((p, i) => {
      if (i > 0 && p.start > s.periods[i - 1].end) cols.push({ kind: "b" });
      cols.push({ kind: "p", ...p });
    });
    return html`<div class="sheet">
  ${head}
  <div class="title">${l.title}</div>
  <div class="sub">${name(s.cls)} — ${s.section} · ${l.shift[s.shift]} · ${s.session}${s.classTeacher ? html` · ${l.classTeacher}: ${name(s.classTeacher)}` : null}</div>
  <table>
    <thead><tr><th class="d">${l.day}</th>${cols.map((c) => (c.kind === "b" ? html`<th class="brk"></th>` : html`<th>${l.period(c.periodNo)}<span class="t">${o.time(c.start)}–${o.time(c.end)}</span></th>`))}</tr></thead>
    <tbody>${o.data.days.map((d, di) => html`<tr><td class="d">${l.days[d]}</td>${cols.map((c) => {
      if (c.kind === "b") return di === 0 ? html`<td class="brk" rowspan="${o.data.days.length}"><span>${l.break}</span></td>` : null;
      const cell = s.cells[`${d}:${c.periodNo}`];
      return cell
        ? html`<td><span class="s">${name(cell.subject)}</span>${cell.teacher ? html`<span class="tc">${name(cell.teacher)}</span>` : null}${cell.room ? html`<span class="rm">${l.room}: ${cell.room}</span>` : null}</td>`
        : html`<td class="free">—</td>`;
    })}</tr>`)}</tbody>
  </table>
  ${foot}
</div>`;
  };

  const teacher = (t: TeacherSheet): SafeHtml => html`<div class="sheet">
  ${head}
  <div class="title">${l.teacherTitle}</div>
  <div class="sub">${name(t.teacher)} · ${t.teacher.designation}</div>
  <table class="list">
    <tbody>${o.data.days.map((d) => html`<tr><td class="d">${l.days[d]}</td><td>${
      t.byDay[d]?.length
        ? t.byDay[d].map((p) => html`<span class="p"><b>${o.time(p.start)}–${o.time(p.end)}</b> ${name(p.cls)} ${p.section}${p.subject ? html` · ${name(p.subject)}` : null}${p.room ? html` · ${l.room} ${p.room}` : null}</span>`)
        : html`<span class="free">${l.free}</span>`
    }</td></tr>`)}</tbody>
  </table>
  ${foot}
</div>`;

  return String(html`<!doctype html>
<html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>${o.data.sheets.map((s) => (s.kind === "section" ? section(s) : teacher(s)))}</body></html>`);
}
