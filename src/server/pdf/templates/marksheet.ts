// A marksheet (US-7.6, T4.10): A4 portrait, one page per student.
//   head      logo, school, address · EIIN; title; exam (or "final result") and session
//   student   name, father, mother, ID, class, section, group, roll
//   subjects  code, name, full marks (a two-paper subject: a row per paper, its total, grade and point
//             across both), [CQ / MCQ / practical — when the subjects are split into parts,
//             one exam's result], [each exam's marks — weighted final only], marks, the class's
//             highest marks (results processed since T4.20), grade, point
//   summary   total, GPA, grade, result, merit in class and section; attendance; failed subjects
//   extra     subjects the school doesn't count (T4.21): their own table under the main one
//   remark    the teacher's comment, when there is one (comment-only classes: the main assessment)
//   grades    the grade scale (a small table)
//   signs     class teacher, guardian, head teacher (with the stored signature)
// Not visible yet → a big "খসড়া / DRAFT" across the page.
import "server-only";
import type { MarksheetData } from "@/server/results/marksheet";
import { html, trusted, type SafeHtml } from "../html";

export type MarksheetLabels = {
  title: string; finalResult: string; session: string;
  student: string; father: string; mother: string; studentId: string; class: string; section: string; group: string; roll: string;
  sl: string; code: string; subject: string; fullMarks: string; obtained: string; weightedNote: string; grade: string; point: string; fourth: string;
  absent: string; leftOut: string; missing: string;
  total: string; gpa: string; letter: string; result: string; passed: string; failed: string; merit: string; sectionMerit: string; failedSubjects: string;
  gradeTable: string; marksRange: string; remark: string;
  highest: string; attendance: string; attendanceDays: string; roundingNote: string; extraSubjects: string;
  cq: string; mcq: string; practical: string; subjectTotal: string;
  classTeacher: string; guardian: string; headTeacher: string;
  draft: string; draftNote: string; publishedOn: string; eiin: string; phone: string;
};

type Options = {
  data: MarksheetData;
  labels: MarksheetLabels;
  bn: boolean;
  fontCss: string;
  number: (n: number) => string; // up to 2 decimals
  fixed2: (n: number) => string; // GPA / point: 4.50
  date: (d: Date) => string;
};

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 portrait; margin: 11mm 12mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 9.5pt; line-height: 1.35; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
table { width: 100%; border-collapse: collapse; }
.page { position: relative; height: 274mm; display: flex; flex-direction: column; page-break-after: always; overflow: hidden; }
.page:last-child { page-break-after: auto; }
.head { display: flex; gap: 4mm; align-items: center; justify-content: center; text-align: center; border-bottom: 0.5mm double #1e3a8a; padding-bottom: 2.5mm; }
.head img { width: 18mm; height: 18mm; object-fit: contain; flex: none; }
.head .school { font-size: 17pt; font-weight: 700; color: #1e3a8a; line-height: 1.15; }
.head .meta { font-size: 8.5pt; color: #444; }
.title { margin: 3mm auto 0; text-align: center; font-weight: 700; font-size: 12pt; color: #fff; background: #1e3a8a; border-radius: 4mm; padding: 0.6mm 8mm; width: fit-content; }
.exam { text-align: center; font-size: 10.5pt; font-weight: 600; margin-top: 1.2mm; }
.top { display: flex; gap: 4mm; margin-top: 3mm; align-items: stretch; }
.who { flex: 1; border: 0.25mm solid #c7d2ea; border-radius: 1.5mm; padding: 2mm 3mm; }
.who td { padding: 0.35mm 0; vertical-align: top; }
.who td.k { color: #555; width: 24mm; white-space: nowrap; }
.who .name { font-weight: 700; font-size: 11pt; }
.grades { width: 46mm; flex: none; font-size: 7.5pt; }
.grades caption { font-weight: 600; text-align: center; padding-bottom: 0.6mm; font-size: 8pt; }
.grades th, .grades td { border: 0.2mm solid #c7d2ea; padding: 0.35mm 1mm; text-align: center; }
.grades th { background: #e8edf8; color: #1e3a8a; font-weight: 600; }
.marks { margin-top: 3.5mm; font-size: 9pt; }
.marks th { background: #e8edf8; color: #1e3a8a; font-weight: 600; padding: 1mm 1.5mm; border: 0.2mm solid #c7d2ea; text-align: center; line-height: 1.2; }
.marks td { padding: 0.9mm 1.5mm; border: 0.2mm solid #ddd; text-align: center; }
.marks td.name { text-align: left; }
.marks td.code { font-family: monospace; font-size: 8.5pt; }
.marks tr.fail td { color: #b91c1c; }
.marks .tag { font-size: 7.5pt; color: #555; }
.marks .note { font-size: 7.5pt; }
.marks .of { font-size: 7pt; color: #777; }
.num { font-variant-numeric: tabular-nums; white-space: nowrap; }
.weighted-note { margin-top: 1mm; font-size: 7.5pt; color: #555; }
.extra-title { margin-top: 2.5mm; margin-bottom: 1mm; font-size: 8.5pt; font-weight: 600; color: #555; }
.summary { margin-top: 3.5mm; display: grid; grid-template-columns: repeat(4, 1fr); gap: 2mm; }
.summary div { border: 0.25mm solid #c7d2ea; border-radius: 1.5mm; padding: 1.5mm 2mm; text-align: center; }
.summary span { display: block; font-size: 7.5pt; color: #555; }
.summary b { font-size: 12pt; }
.summary .bad b { color: #b91c1c; }
.summary .good b { color: #047857; }
.summary.five { grid-template-columns: repeat(5, 1fr); }
.summary small { font-size: 8pt; color: #555; }
.failed-list { margin-top: 2mm; font-size: 8.5pt; color: #b91c1c; }
.remark { margin-top: 2.5mm; border: 0.25mm solid #c7d2ea; border-radius: 1.5mm; padding: 1.5mm 2.5mm; font-size: 9pt; white-space: pre-line; }
.remark b { color: #1e3a8a; }
.signs { margin-top: auto; display: flex; justify-content: space-between; align-items: flex-end; padding-top: 16mm; font-size: 8.5pt; }
.signs > div { width: 42mm; text-align: center; }
.signs img { height: 11mm; max-width: 40mm; object-fit: contain; display: block; margin: 0 auto -1mm; }
.signs .line { border-top: 0.25mm solid #444; padding-top: 0.6mm; }
.foot { margin-top: 3mm; display: flex; justify-content: space-between; font-size: 7.5pt; color: #777; }
.draft { position: absolute; left: 50%; top: 46%; transform: translate(-50%, -50%) rotate(-28deg); border: 1.2mm solid #b91c1c; color: #b91c1c; font-weight: 700; font-size: 44pt; padding: 1mm 10mm; border-radius: 3mm; opacity: 0.22; white-space: nowrap; }
`;

function page(o: Options, s: MarksheetData["students"][number]): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const weights = d.weights;
  const hasHighest = s.subjects.some((x) => x.highest !== null); // results processed before T4.20 have none
  const meta = [d.school.address, d.school.phone ? `${l.phone}: ${d.school.phone}` : null, d.school.eiin ? `${l.eiin}: ${d.school.eiin}` : null].filter(Boolean).join(" · ");
  const row = (k: string, v: string | SafeHtml | null) => (v ? html`<tr><td class="k">${k}</td><td>: ${v}</td></tr>` : null);
  // a subject the school doesn't count (T4.21) has its own table, and never makes the student fail
  const main = s.subjects.filter((x) => !x.extra);
  const extras = s.subjects.filter((x) => x.extra);
  const failedNames = main.filter((x) => x.failed).map((x) => name(x));
  // CQ / MCQ / practical columns: one exam's result (a weighted final has a column per exam instead)
  // whose subjects really are split into parts — a subject of written marks only needs no "CQ" column.
  // Each part that any subject has gets a column; results processed before parts were kept have none.
  const PARTS = [["written", l.cq], ["mcq", l.mcq], ["practical", l.practical]] as const;
  const split = !weights && s.subjects.some((x) => Object.keys(x.parts ?? {}).length > 1);
  const partCols = split ? PARTS.filter(([k]) => s.subjects.some((x) => x.parts?.[k])) : [];
  type Marks = { parts?: (typeof s.subjects)[number]["parts"]; absent: boolean; missing: boolean };
  const partCell = (x: Marks, k: (typeof PARTS)[number][0]) => {
    const p = x.parts?.[k];
    return !p || x.absent || x.missing ? "—" : html`<span class="num">${o.number(p.obtained)}</span><span class="of">/${o.number(p.full)}</span>`;
  };
  const marksCell = (x: Marks & { obtained: number }) =>
    x.absent && !weights ? html`<span class="note">${l.absent}</span>` : x.missing ? html`<span class="note">${l.missing}</span>` : html`<span class="num">${o.number(x.obtained)}</span>`;
  // a two-paper subject (Bangla, English 1st and 2nd paper) gets a row per paper with the paper's
  // own code and name; the subject's total, highest, grade and point span both rows. A weighted
  // final keeps one row a subject (its columns are the exams).
  const papersOf = (x: (typeof s.subjects)[number]) => (!weights && x.papers && x.papers.length > 1 ? x.papers : null);
  const withPapers = s.subjects.some((x) => papersOf(x));
  const examCell = (e: NonNullable<(typeof s.subjects)[number]["perExam"]>[number]) =>
    e.leftOut ? html`<span class="note">${l.leftOut}</span>` : e.absent ? html`<span class="note">${l.absent}</span>` : e.full === 0 || e.missing ? "—" : html`<span class="num">${o.number(e.obtained)}</span>`;

  const marksTable = (rows: typeof s.subjects, from = 0) => html`<table class="marks">
    <tr>
      <th>${l.sl}</th><th>${l.code}</th><th>${l.subject}</th><th>${l.fullMarks}</th>
      ${partCols.map(([, label]) => html`<th>${label}</th>`)}
      ${weights?.map((w) => html`<th>${w.exam}<br><span class="tag">${o.number(w.weight)}%</span></th>`)}
      <th>${l.obtained}</th>${withPapers ? html`<th>${l.subjectTotal}</th>` : null}${hasHighest ? html`<th>${l.highest}</th>` : null}<th>${l.grade}</th><th>${l.point}</th>
    </tr>
    ${rows.map((x, i) => {
      const papers = papersOf(x);
      const fail = x.failed && !x.extra ? "fail" : "";
      const rs = papers ? trusted(` rowspan="${papers.length}"`) : ""; // only a two-paper subject's cells span rows
      const fourth = x.fourth ? html` <span class="tag">(${l.fourth})</span>` : null;
      // the cells that belong to the whole subject (on its first row, spanning its papers)
      const tail = html`${withPapers ? html`<td${rs}>${marksCell(x)}</td>` : null}
        ${hasHighest ? html`<td class="num"${rs}>${x.highest === null ? "—" : o.number(x.highest)}</td>` : null}
        <td${rs}>${x.letter}</td>
        <td class="num"${rs}>${x.point === null ? "—" : o.fixed2(x.point)}</td>`;
      if (papers) {
        return papers.map((pp, j) => html`<tr class="${fail}">
        ${j === 0 ? html`<td class="num"${rs}>${o.number(from + i + 1)}</td>` : null}
        <td class="code">${pp.code}</td>
        <td class="name">${name(pp)}${j === 0 ? fourth : null}</td>
        <td class="num">${o.number(pp.full)}</td>
        ${partCols.map(([k]) => html`<td>${partCell(pp, k)}</td>`)}
        <td>${marksCell(pp)}</td>
        ${j === 0 ? tail : null}
      </tr>`);
      }
      return html`<tr class="${fail}">
        <td class="num">${o.number(from + i + 1)}</td>
        <td class="code">${x.code}</td>
        <td class="name">${name(x)}${fourth}</td>
        <td class="num">${o.number(x.full)}</td>
        ${partCols.map(([k]) => html`<td>${partCell(x, k)}</td>`)}
        ${x.perExam?.map((e) => html`<td>${examCell(e)}</td>`)}
        <td>${marksCell(x)}</td>
        ${tail}
      </tr>`;
    })}
  </table>`;

  return html`
<section class="page">
  <div class="head">
    ${d.school.logo ? html`<img src="${d.school.logo}" alt="">` : null}
    <div>
      <div class="school">${bn ? d.school.nameBn : d.school.nameEn}</div>
      <div class="meta">${meta}</div>
    </div>
  </div>
  <div class="title">${l.title}</div>
  <div class="exam">${d.batch.kind === "FINAL" ? l.finalResult : d.batch.exam} · ${l.session} ${d.batch.session}</div>

  <div class="top">
    <div class="who"><table>
      <tr><td class="k">${l.student}</td><td>: <span class="name">${name(s)}</span></td></tr>
      ${row(l.father, s.father)}
      ${row(l.mother, s.mother)}
      ${row(l.studentId, s.studentCode)}
      ${row(l.class, html`${name(d.batch.class)} · ${l.section}: ${s.section}${s.group ? html` · ${l.group}: ${name(s.group)}` : null}`)}
      ${row(l.roll, o.number(s.roll))}
    </table></div>
    ${d.scale.length
      ? html`<table class="grades"><caption>${l.gradeTable}</caption>
          <tr><th>${l.marksRange}</th><th>${l.letter}</th><th>${l.point}</th></tr>
          ${d.scale.map((g) => html`<tr><td class="num">${o.number(g.min)}–${o.number(g.max)}</td><td>${g.letter}</td><td class="num">${o.fixed2(g.point)}</td></tr>`)}
        </table>`
      : null}
  </div>

  ${marksTable(main)}
  ${extras.length
    ? html`<p class="extra-title">${l.extraSubjects}</p>
  ${marksTable(extras, main.length)}`
    : null}
  ${weights ? html`<p class="weighted-note">${l.weightedNote}</p>` : null}
  ${s.rounded ? html`<p class="weighted-note">${l.roundingNote}</p>` : null}

  <div class="summary${s.attendance ? " five" : ""}">
    <div><span>${l.total}</span><b class="num">${o.number(s.total)}</b> / ${o.number(s.fullMarks)}</div>
    <div class="${s.passed ? "good" : "bad"}"><span>${l.gpa} · ${l.letter}</span><b class="num">${s.graded ? o.fixed2(s.gpa) : "—"}</b> · ${s.letter}</div>
    <div class="${s.passed ? "good" : "bad"}"><span>${l.result}</span><b>${s.passed ? l.passed : l.failed}</b></div>
    <div><span>${l.merit} · ${l.sectionMerit}</span><b class="num">${s.merit ? o.number(s.merit) : "—"}</b> · ${s.sectionMerit ? o.number(s.sectionMerit) : "—"}</div>
    ${s.attendance
      ? html`<div><span>${l.attendance}</span><b class="num">${o.number(s.attendance.attended)}</b> / ${o.number(s.attendance.days)} <small>${l.attendanceDays}</small>${s.attendance.rate !== null ? html`<small> (${o.number(s.attendance.rate)}%)</small>` : null}</div>`
      : null}
  </div>
  ${failedNames.length ? html`<p class="failed-list">${l.failedSubjects}: ${failedNames.join(", ")}</p>` : null}
  ${s.remark ? html`<p class="remark"><b>${l.remark}:</b> ${s.remark}</p>` : null}

  <div class="signs">
    <div><div class="line">${l.classTeacher}</div></div>
    <div><div class="line">${l.guardian}</div></div>
    <div>${d.school.signature ? html`<img src="${d.school.signature}" alt="">` : null}<div class="line">${l.headTeacher}</div></div>
  </div>
  <div class="foot">
    <span>${d.batch.draft ? l.draftNote : d.batch.publishedAt ? `${l.publishedOn}: ${o.date(d.batch.publishedAt)}` : ""}</span>
    <span>${s.studentCode}</span>
  </div>
  ${d.batch.draft ? html`<div class="draft">${l.draft}</div>` : null}
</section>`;
}

export function marksheetHtml(o: Options): string {
  return html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>${o.data.students.map((s) => page(o, s))}</body></html>`.value;
}
