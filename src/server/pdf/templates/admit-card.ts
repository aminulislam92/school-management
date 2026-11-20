// Admit cards (প্রবেশপত্র, US-7.6): two on an A4 page (each half an A4, landscape-ish), with a
// dashed line to cut along. Left: school, photo, the student. Right: the routine — the subjects
// THIS student sits, with dates and times (the exam's usual time once, a subject's own under its date). Bottom: rules and signatures.
import "server-only";
import type { AdmitCardData } from "@/server/exams/admit-cards";
import { html, trusted, type SafeHtml } from "../html";

export type AdmitCardLabels = {
  title: string; session: string; student: string; studentId: string; class: string; section: string; group: string; roll: string;
  routine: string; date: string; subject: string; code: string; noDate: string; photo: string; time: string;
  rules: string[]; classTeacher: string; headTeacher: string; eiin: string;
};

type Options = {
  data: AdmitCardData;
  labels: AdmitCardLabels;
  bn: boolean;
  fontCss: string;
  number: (n: number) => string;
  day: (ymd: string) => string; // "১২ নভে, বৃহঃ"
  clock?: (hhmm: string) => string; // "সকাল ১০:০০"
};

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 8.5pt; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { width: 210mm; height: 297mm; display: flex; flex-direction: column; }
/* a page before every sheet but the first (not "after each but the last": the PDF credit is added after the sheets) */
.sheet + .sheet { break-before: page; }
.card { height: 148.5mm; padding: 8mm 10mm; display: flex; flex-direction: column; }
.card + .card { border-top: 0.3mm dashed #999; }
.head { display: flex; gap: 3mm; align-items: center; border-bottom: 0.4mm solid #1e3a8a; padding-bottom: 1.6mm; }
.head img { width: 12mm; height: 12mm; object-fit: contain; }
.head .school { font-size: 13pt; font-weight: 700; color: #1e3a8a; line-height: 1.15; }
.head .meta { font-size: 7.5pt; color: #444; }
.head .badge { margin-left: auto; text-align: right; }
.head .badge b { display: inline-block; background: #1e3a8a; color: #fff; border-radius: 3mm; padding: 0.4mm 5mm; font-size: 11pt; }
.head .badge div { font-size: 8.5pt; font-weight: 600; margin-top: 0.6mm; }
.body { display: flex; gap: 5mm; margin-top: 3mm; flex: 1; min-height: 0; }
.left { width: 72mm; flex: none; display: flex; flex-direction: column; gap: 2.5mm; }
.photo { width: 25mm; height: 30mm; border: 0.3mm solid #999; object-fit: cover; display: flex; align-items: center; justify-content: center; color: #999; font-size: 7pt; }
.who td { padding: 0.4mm 0; vertical-align: top; }
.who td.k { color: #555; width: 18mm; white-space: nowrap; }
.who .name { font-weight: 700; font-size: 10.5pt; }
.who .roll { font-weight: 700; font-size: 12pt; }
.right { flex: 1; min-width: 0; }
.right h3 { font-size: 9pt; color: #1e3a8a; margin-bottom: 1mm; }
.right .time { font-size: 8pt; margin: -0.5mm 0 1mm; }
.routine td.d .t { display: block; font-size: 0.85em; color: #1e3a8a; }
table { width: 100%; border-collapse: collapse; }
.routine th { background: #e8edf8; color: #1e3a8a; font-weight: 600; text-align: left; padding: 0.6mm 1.5mm; border: 0.2mm solid #c7d2ea; }
.routine td { padding: 0.45mm 1.5mm; border: 0.2mm solid #ddd; }
.routine td.d { white-space: nowrap; width: 24mm; }
.routine td.c { font-family: monospace; width: 11mm; }
.rules { margin-top: 2mm; font-size: 7.3pt; color: #333; padding-left: 4mm; }
.signs { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 2mm; font-size: 8pt; }
.signs > div { width: 40mm; text-align: center; }
.signs img { height: 9mm; max-width: 38mm; object-fit: contain; display: block; margin: 0 auto -1mm; }
.signs .line { border-top: 0.25mm solid #444; padding-top: 0.5mm; }
`;

function card(o: Options, c: AdmitCardData["cards"][number]): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const meta = [d.school.address, d.school.eiin ? `${l.eiin}: ${d.school.eiin}` : null].filter(Boolean).join(" · ");
  const row = (k: string, v: string | SafeHtml | null) => (v ? html`<tr><td class="k">${k}</td><td>: ${v}</td></tr>` : null);
  // Many subjects: smaller rows so the card still fits.
  const tight = c.routine.length > 14 ? ' style="font-size:7.3pt"' : "";
  const clock = o.clock ?? ((x: string) => x);
  const span = (s: string, e: string) => `${clock(s)} – ${clock(e)}`;
  return html`
<div class="card">
  <div class="head">
    ${d.school.logo ? html`<img src="${d.school.logo}" alt="">` : null}
    <div><div class="school">${bn ? d.school.nameBn : d.school.nameEn}</div><div class="meta">${meta}</div></div>
    <div class="badge"><b>${l.title}</b><div>${d.exam.name} · ${l.session} ${d.exam.session}</div></div>
  </div>
  <div class="body">
    <div class="left">
      ${c.photo ? html`<img class="photo" src="${c.photo}" alt="">` : html`<div class="photo">${l.photo}</div>`}
      <table class="who">
        <tr><td class="k">${l.student}</td><td>: <span class="name">${name(c)}</span></td></tr>
        ${row(l.studentId, c.studentCode)}
        ${row(l.class, html`${name(c.class)} · ${l.section}: ${c.section}`)}
        ${row(l.group, c.group ? name(c.group) : null)}
        <tr><td class="k">${l.roll}</td><td>: <span class="roll">${o.number(c.roll)}</span></td></tr>
      </table>
    </div>
    <div class="right">
      <h3>${l.routine}</h3>
      ${d.sitting ? html`<div class="time">${l.time}: <b>${span(d.sitting.start, d.sitting.end)}</b></div>` : null}
      <table class="routine"${trusted(tight)}>
        <tr><th>${l.date}</th><th>${l.code}</th><th>${l.subject}</th></tr>
        ${c.routine.map((r) => html`<tr><td class="d">${r.date ? o.day(r.date) : l.noDate}${r.start && r.end ? html`<span class="t">${span(r.start, r.end)}</span>` : null}</td><td class="c">${r.code}</td><td>${name(r)}</td></tr>`)}
      </table>
    </div>
  </div>
  <ol class="rules">${l.rules.map((r) => html`<li>${r}</li>`)}</ol>
  <div class="signs">
    <div><div class="line">${l.classTeacher}</div></div>
    <div>${d.school.signature ? html`<img src="${d.school.signature}" alt="">` : null}<div class="line">${l.headTeacher}</div></div>
  </div>
</div>`;
}

export function admitCardsHtml(o: Options): string {
  const pages: SafeHtml[] = [];
  for (let i = 0; i < o.data.cards.length; i += 2) pages.push(html`<div class="sheet">${o.data.cards.slice(i, i + 2).map((c) => card(o, c))}</div>`);
  return html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>${pages}</body></html>`.value;
}
