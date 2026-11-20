// The admission test's admit card (ভর্তি পরীক্ষার প্রবেশপত্র): two on an A4 page with a dashed
// line to cut along, like the school's own exam cards. The child's photo from the application,
// the test roll in big type, who they are, when and where the test is, the rules, the head's signature.
import "server-only";
import type { ExamCardData } from "@/server/admission/admission-exam";
import { html, trusted, type SafeHtml } from "../html";

export type AdmissionCardLabels = {
  title: string; test: string; session: string; roll: string; name: string; father: string; mother: string; class: string; appNo: string;
  when: string; where: string; room: string; seat: string; photo: string; rulesTitle: string; rules: string[]; headTeacher: string; eiin: string;
};

type Options = {
  data: ExamCardData;
  labels: AdmissionCardLabels;
  bn: boolean;
  fontCss: string;
  number: (n: number) => string;
  when: string; // "৫ ডিসেম্বর ২০২৬, শনিবার, সকাল ১০:০০", made by the caller in Dhaka time
};

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 9pt; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { width: 210mm; height: 297mm; display: flex; flex-direction: column; }
/* a page before every sheet but the first (not "after each but the last": the PDF credit is added after the sheets) */
.sheet + .sheet { break-before: page; }
.card { height: 148.5mm; padding: 9mm 12mm; display: flex; flex-direction: column; }
.card + .card { border-top: 0.3mm dashed #999; }
.head { display: flex; gap: 3mm; align-items: center; border-bottom: 0.4mm solid #14532d; padding-bottom: 1.8mm; }
.head img { width: 13mm; height: 13mm; object-fit: contain; }
.head .school { font-size: 14pt; font-weight: 700; color: #14532d; line-height: 1.15; }
.head .meta { font-size: 7.5pt; color: #444; }
.head .badge { margin-left: auto; text-align: right; }
.head .badge b { display: inline-block; background: #14532d; color: #fff; border-radius: 3mm; padding: 0.4mm 5mm; font-size: 11.5pt; }
.head .badge div { font-size: 8.5pt; font-weight: 600; margin-top: 0.6mm; }
.body { display: flex; gap: 6mm; margin-top: 4mm; }
.photo { width: 30mm; height: 38mm; flex: none; border: 0.3mm solid #999; object-fit: cover; display: flex; align-items: center; justify-content: center; color: #999; font-size: 7pt; }
.who { flex: 1; min-width: 0; border-collapse: collapse; }
.who td { padding: 0.7mm 0; vertical-align: top; }
.who td.k { color: #555; width: 27mm; white-space: nowrap; }
.who .name { font-weight: 700; font-size: 11pt; }
.rollbox { flex: none; width: 34mm; border: 0.5mm solid #14532d; border-radius: 2mm; text-align: center; align-self: flex-start; padding: 1.5mm 0 2mm; }
.rollbox div { font-size: 8pt; color: #14532d; font-weight: 600; }
.rollbox b { font-size: 24pt; line-height: 1.1; }
.when { margin-top: 4mm; border: 0.3mm solid #b7cbbd; background: #eef5f0; border-radius: 1.5mm; padding: 2mm 3mm; display: flex; gap: 8mm; }
.when div span { display: block; font-size: 7.5pt; color: #14532d; font-weight: 600; }
.when div b { font-size: 10pt; }
.rules { margin-top: 3mm; font-size: 8pt; color: #333; }
.rules h4 { font-size: 8.5pt; color: #14532d; margin-bottom: 0.6mm; }
.rules ol { padding-left: 4.5mm; }
.signs { margin-top: auto; display: flex; justify-content: flex-end; font-size: 8.5pt; }
.signs > div { width: 45mm; text-align: center; }
.signs img { height: 10mm; max-width: 42mm; object-fit: contain; display: block; margin: 0 auto -1mm; }
.signs .line { border-top: 0.25mm solid #444; padding-top: 0.5mm; }
`;

function card(o: Options, c: ExamCardData["cards"][number]): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const meta = [d.school.address, d.school.eiin ? `${l.eiin}: ${d.school.eiin}` : null].filter(Boolean).join(" · ");
  const rules = [...d.exam.rules, ...l.rules];
  return html`
<div class="card">
  <div class="head">
    ${d.school.logo ? html`<img src="${d.school.logo}" alt="">` : null}
    <div><div class="school">${bn ? d.school.nameBn : d.school.nameEn}</div><div class="meta">${meta}</div></div>
    <div class="badge"><b>${l.title}</b><div>${l.test} · ${l.session} ${d.session}</div></div>
  </div>
  <div class="body">
    ${c.photo ? html`<img class="photo" src="${c.photo}" alt="">` : html`<div class="photo">${l.photo}</div>`}
    <table class="who">
      <tr><td class="k">${l.name}</td><td>: <span class="name">${bn ? c.nameBn : c.nameEn}</span>${bn ? html`<br><span style="padding-left:2.5mm">${c.nameEn}</span>` : null}</td></tr>
      <tr><td class="k">${l.father}</td><td>: ${c.fatherName}</td></tr>
      <tr><td class="k">${l.mother}</td><td>: ${c.motherName}</td></tr>
      <tr><td class="k">${l.class}</td><td>: ${name(d.class)}${c.group ? ` (${name(c.group)})` : ""}</td></tr>
      <tr><td class="k">${l.appNo}</td><td>: ${c.appNo}</td></tr>
    </table>
    <div class="rollbox"><div>${l.roll}</div><b>${o.number(c.roll)}</b></div>
  </div>
  <div class="when">
    <div><span>${l.when}</span><b>${o.when}</b></div>
    <div><span>${l.where}</span><b>${d.exam.place}</b></div>
    ${c.place ? html`<div><span>${l.room}</span><b>${c.place.room} · ${l.seat} ${o.number(c.place.seat)}</b></div>` : null}
  </div>
  <div class="rules"><h4>${l.rulesTitle}</h4><ol>${rules.map((r) => html`<li>${r}</li>`)}</ol></div>
  <div class="signs">
    <div>${d.school.signature ? html`<img src="${d.school.signature}" alt="">` : null}<div class="line">${l.headTeacher}</div></div>
  </div>
</div>`;
}

export function admissionCardsHtml(o: Options): string {
  const pages: SafeHtml[] = [];
  for (let i = 0; i < o.data.cards.length; i += 2) pages.push(html`<div class="sheet">${o.data.cards.slice(i, i + 2).map((c) => card(o, c))}</div>`);
  return html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>${pages}</body></html>`.value;
}
