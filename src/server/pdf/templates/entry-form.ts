// T28, two A4 sheets for one class: the entry form on paper (for a family without a phone; the
// office types it in), and the poster with the QR code of the class's link.
import "server-only";
import { html, type SafeHtml, trusted } from "../html";
import { SHEET_CSS } from "./admission-sheet";

type School = { nameBn: string; nameEn: string; address: string; logo: string | null };
type Common = { school: School; bn: boolean; fontCss: string; cls: string; session: string };

export type PaperOptions = Common & {
  text: { title: string; class: string; session: string; photo: string; fillNote: string; optional: string; tick: string; subjects: string; guardianSign: string; officeSign: string; present: string; permanent: string; dateHint: string };
  parts: { class: string; child: string; parents: string; more: string };
  fields: Record<string, string>; // the online form's own words
  place: Record<string, string>;
  choices: { sections: string[]; groups: string[]; subjects: string[]; genders: string[]; religions: string[]; guardians: string[] };
  needs: { group: boolean; parentsEn: boolean };
};

const CSS = `
body { font-size: 9.5pt; }
.row { display: flex; gap: 4mm; margin-top: 1.5mm; }
.row > div { flex: 1; }
.l { font-size: 8pt; color: #333; } .l i { color: #777; font-style: normal; }
.line { border-bottom: 0.25mm solid #555; height: 5.7mm; }
.cells { display: flex; margin-top: 0.8mm; }
.cells span { flex: none; width: 5.2mm; height: 5.8mm; border: 0.25mm solid #777; margin-left: -0.25mm; }
.cells span:first-child { margin-left: 0; }
.cells span.gap { border: 0; width: 2mm; }
.ticks { display: flex; flex-wrap: wrap; gap: 1mm 3mm; padding-top: 1.4mm; }
.ticks span::before { content: ""; display: inline-block; width: 3.4mm; height: 3.4mm; border: 0.3mm solid #333; margin-right: 1.2mm; vertical-align: -0.5mm; }
h2 { margin-top: 2.6mm; }
.signs { margin-top: 10mm; } .signs .line { height: auto; border-bottom: 0; }
.note { margin-top: 2mm; font-size: 8.5pt; color: #444; }
.top { display: flex; gap: 5mm; } .top > .fields { flex: 1; }`;

const page = (o: Common, css: string, body: SafeHtml) =>
  html`<!doctype html><html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(SHEET_CSS)}${trusted(css)}</style></head><body>${body}</body></html>`.toString();
const schoolName = (o: Common) => (o.bn ? o.school.nameBn : o.school.nameEn);

export function entryPaperHtml(o: PaperOptions): string {
  const { text: t, fields: f, place: p } = o;
  const label = (s: string, must: boolean) => html`<div class="l">${s}${must ? " *" : null}</div>`;
  const line = (s: string, must = false, grow = 1) => html`<div style="flex: ${grow}">${label(s, must)}<div class="line"></div></div>`;
  const cells = (s: string, groups: number[], must = false, hint = "") => html`<div style="flex: none">${label(hint ? `${s} (${hint})` : s, must)}<div class="cells">${groups.flatMap((n, i) => [i ? html`<span class="gap"></span>` : null, ...Array.from({ length: n }, () => html`<span></span>`)])}</div></div>`;
  const ticks = (s: string, list: string[], must = false, grow = 1) => html`<div style="flex: ${grow}">${label(`${s} (${t.tick})`, must)}<div class="ticks">${list.map((x) => html`<span>${x}</span>`)}</div></div>`;
  const row = (...x: SafeHtml[]) => html`<div class="row">${x}</div>`;
  const address = (title: string, must: boolean) => html`<h2>${title}</h2>
${row(line(p.village, must, 2), line(p.postOffice, must), cells(p.postCode, [4]))}${row(line(p.union, must), line(p.upazila, must), line(p.district, must))}`;
  return page(o, CSS, html`
<div class="head">
  ${o.school.logo ? html`<img src="${o.school.logo}" alt="">` : null}
  <div><div class="school">${schoolName(o)}</div><div class="meta">${o.school.address}</div></div>
  <div class="badge"><b>${t.title}</b><div>${t.class}: ${o.cls}</div><div>${t.session}: ${o.session}</div></div>
</div>
<p class="note">${t.fillNote}</p>
<div class="top"><div class="fields">
  <h2>${o.parts.class}</h2>
  ${row(o.choices.sections.length <= 6 ? ticks(f.sectionId, o.choices.sections, true) : line(f.sectionId, true), cells(f.roll, [3], true))}
  ${o.needs.group ? row(ticks(f.groupId, o.choices.groups, true)) : null}
  <h2>${o.parts.child}</h2>
  ${row(line(f.nameBn, true))}
  ${row(line(f.nameEn, true))}
</div><div class="photo" style="margin-top: 4mm">${t.photo}</div></div>
${row(cells(f.dateOfBirth, [2, 2, 4], true, t.dateHint), ticks(f.gender, o.choices.genders, true, 3), ticks(f.religion, o.choices.religions, true, 5))}
${o.choices.subjects.length ? html`<div class="row"><div><div class="l">${t.subjects}</div><div class="ticks">${o.choices.subjects.map((x) => html`<span>${x}</span>`)}</div></div></div>` : null}
<h2>${o.parts.parents}</h2>
${row(line(f.fatherName, true), line(f.motherName, true))}
${o.needs.parentsEn ? row(line(f.fatherNameEn, true), line(f.motherNameEn, true)) : null}
${row(ticks(f.guardianRelation, o.choices.guardians, true), line(f.guardianName), line(f.guardianLabel))}
${row(cells(f.phone, [11], true))}
${address(t.present, true)}
${address(t.permanent, false)}
<h2>${o.parts.more} <span class="muted">(${t.optional})</span></h2>
${row(cells(f.birthRegNo, [17]), line(f.bloodGroup))}
${row(line(f.fatherNid), line(f.fatherOccupation))}
${row(line(f.motherNid), line(f.motherOccupation))}
<div class="signs"><div><div style="border-top: 0.25mm solid #444">${t.guardianSign}</div></div><div></div><div><div style="border-top: 0.25mm solid #444">${t.officeSign}</div></div></div>`);
}

export type PosterOptions = Common & { qr: string; url: string; lastDay: string | null; text: { posterTitle: string; posterText: string; step1: string; step2: string; step3: string; ready: string }; number: (n: number) => string };

const POSTER_CSS = `
@page { size: A4 portrait; margin: 14mm; }
body { text-align: center; font-size: 15pt; line-height: 1.45; }
.logo { height: 24mm; } .school { font-size: 25pt; font-weight: 700; color: #1e3a5f; line-height: 1.2; margin-top: 2mm; }
.t { font-size: 34pt; font-weight: 700; line-height: 1.2; margin-top: 8mm; } .cls { font-size: 22pt; font-weight: 700; color: #1e3a5f; margin-top: 2mm; }
.qr { width: 88mm; height: 88mm; margin: 5mm auto 2mm; } .qr svg { width: 100%; height: 100%; }
.url { font-family: "Courier New", monospace; font-size: 15pt; font-weight: 700; word-break: break-all; }
ol { list-style: none; margin: 7mm auto 0; max-width: 150mm; text-align: left; } li { display: flex; gap: 4mm; margin-top: 2mm; } li b { flex: none; width: 6mm; color: #1e3a5f; }
.last { margin-top: 5mm; font-size: 18pt; font-weight: 700; }`;

export function entryPosterHtml(o: PosterOptions): string {
  const { text: t } = o;
  return page(o, POSTER_CSS, html`
${o.school.logo ? html`<img class="logo" src="${o.school.logo}" alt="">` : null}
<div class="school">${schoolName(o)}</div>
<div class="t">${t.posterTitle}</div>
<div class="cls">${o.cls}, ${o.session}</div>
<p style="margin-top: 4mm">${t.posterText}</p>
<div class="qr">${trusted(o.qr)}</div>
<div class="url">${o.url}</div>
<ol>${[t.step1, t.step2, t.step3].map((s, i) => html`<li><b>${o.number(i + 1)}</b><span>${s}</span></li>`)}</ol>
<p style="margin-top: 5mm">${t.ready}</p>
${o.lastDay ? html`<div class="last">${o.lastDay}</div>` : null}`);
}
