// A section's class plans for one week (T15.6) as a PDF: A4 landscape, one row per plan (subject,
// day or "whole week", topic, outcomes, method, materials, assessment, teacher), the head teacher's
// signature (the school's image, when there is one) and the time it was printed. Published plans only.
import "server-only";
import { html, trusted } from "../html";

export type LessonPlansPdfLabels = {
  title: string; week: string; subject: string; day: string; wholeWeek: string; topic: string; outcomes: string; method: string;
  materials: string; assessment: string; teacher: string; head: string; printed: string; none: string;
};

type Plan = { id: number; kind: "DAILY" | "WEEKLY"; date: string; topic: string; outcomes: string | null; method: string | null; materials: string | null; assessment: string | null; subject: { code: string; nameBn: string | null; nameEn: string }; teacher: { nameBn: string | null; nameEn: string } | null };

type Options = {
  school: { nameBn: string; nameEn: string; address: string; logo: string | null; signature: string | null };
  section: string; // "ষষ্ঠ — ক"
  weekLabel: string; // "২৮ নভে. – ৪ ডিসে. ২০২৬"
  plans: readonly Plan[];
  day: (ymd: string) => string;
  labels: LessonPlansPdfLabels; bn: boolean; fontCss: string; printed: string;
};

export function lessonPlansHtml(o: Options): string {
  const { labels: l, bn } = o;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const css = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 landscape; margin: 9mm 9mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 8.5pt; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.head { display: flex; align-items: center; justify-content: center; gap: 4mm; }
.head img { height: 13mm; }
.school { text-align: center; font-size: 15pt; font-weight: 700; color: #1e3a8a; }
.addr { text-align: center; color: #444; font-size: 8pt; }
.title { text-align: center; font-size: 12pt; font-weight: 600; margin-top: 1.5mm; }
.sub { text-align: center; color: #333; margin-top: 0.5mm; }
table { width: 100%; border-collapse: collapse; margin-top: 3mm; table-layout: fixed; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
th { background: #e8edf8; color: #1e3a8a; font-weight: 600; text-align: left; padding: 1mm; border: 0.2mm solid #c7d2ea; }
td { padding: 0.8mm 1.2mm; border: 0.2mm solid #ccc; vertical-align: top; white-space: pre-line; overflow-wrap: anywhere; }
td.s { font-weight: 600; }
.code { color: #666; font-size: 0.85em; font-weight: 400; }
.none { margin-top: 8mm; text-align: center; color: #555; }
.sign { margin-top: 12mm; display: flex; justify-content: flex-end; }
.sign div { min-width: 55mm; text-align: center; }
.sign img { max-height: 14mm; max-width: 50mm; display: block; margin: 0 auto 1mm; }
.sign span { display: block; border-top: 0.2mm solid #333; padding-top: 1mm; }
.foot { margin-top: 2mm; text-align: right; font-size: 7pt; color: #777; }
`;
  return html`<!doctype html>
<html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(css)}</style></head>
<body>
  <div class="head">${o.school.logo ? html`<img src="${o.school.logo}" alt="">` : null}<div><div class="school">${name(o.school)}</div>${o.school.address ? html`<div class="addr">${o.school.address}</div>` : null}</div></div>
  <div class="title">${l.title} — ${o.section}</div>
  <div class="sub">${l.week}: ${o.weekLabel}</div>
  ${o.plans.length === 0
    ? html`<p class="none">${l.none}</p>`
    : html`<table>
    <thead><tr>
      <th style="width:24mm">${l.subject}</th><th style="width:24mm">${l.day}</th><th style="width:34mm">${l.topic}</th><th>${l.outcomes}</th><th>${l.method}</th>
      <th style="width:28mm">${l.materials}</th><th style="width:34mm">${l.assessment}</th><th style="width:26mm">${l.teacher}</th>
    </tr></thead>
    ${o.plans.map((p) => html`<tr>
      <td class="s">${name(p.subject)} <span class="code">${p.subject.code}</span></td>
      <td>${p.kind === "WEEKLY" ? l.wholeWeek : o.day(p.date)}</td>
      <td>${p.topic}</td><td>${p.outcomes ?? ""}</td><td>${p.method ?? ""}</td><td>${p.materials ?? ""}</td><td>${p.assessment ?? ""}</td>
      <td>${p.teacher ? name(p.teacher) : ""}</td>
    </tr>`)}
  </table>`}
  <div class="sign"><div>${o.school.signature ? html`<img src="${o.school.signature}" alt="">` : html`<div style="height:14mm"></div>`}<span>${l.head}</span></div></div>
  <p class="foot">${l.printed}: ${o.printed}</p>
</body></html>`.value;
}
