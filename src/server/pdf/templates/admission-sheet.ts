// The admission form (ভর্তি ফরম) as a printed A4 page: the school's head, the student's ID,
// class, section, roll and group in a band with the photo (the ID also as a barcode, for a scanner), then the student, the parents, the
// guardians, the addresses and the list of subjects, and three signature lines at the bottom.
import "server-only";
import type { AdmissionSheetData } from "@/server/students/admission-sheet";
import { html, SafeHtml, trusted } from "../html";

export type AdmissionSheetLabels = {
  title: string; session: string; eiin: string; phone: string; studentId: string; class: string; section: string; roll: string; group: string; admissionDate: string;
  photo: string; studentPart: string; nameBn: string; nameEn: string; dateOfBirth: string; birthRegNo: string; gender: string; religion: string; bloodGroup: string; previousSchool: string;
  parentsPart: string; father: string; mother: string; name: string; nameInEnglish: string; mobile: string; nid: string; occupation: string; dead: string;
  guardiansPart: string; relation: string; primary: string; addressPart: string; present: string; permanent: string;
  subjectsPart: string; code: string; subject: string; kind: string; kinds: Record<"COMPULSORY" | "RELIGION" | "OPTIONAL" | "FOURTH", string>; noSubjects: string;
  declaration: string; guardianSign: string; teacherSign: string; headSign: string; printed: string;
};

type Options = {
  data: AdmissionSheetData;
  labels: AdmissionSheetLabels;
  bn: boolean;
  fontCss: string;
  number: (n: number) => string;
  date: (ymd: string) => string;
  gender: (g: string) => string;
  religion: (r: string) => string;
  relation: (g: { relation: string; relationLabel: string | null }) => string;
  barcodeSvg?: string | null; // the student code as Code 128 (made by the caller from our own bars)
};

/** The number and its barcode side by side in the band; the barcode keeps its white margin for the scanner. */
export const ID_CSS = `.band .facts .id { display: flex; align-items: center; justify-content: space-between; gap: 4mm; } .band .facts .id .code { background: #fff; line-height: 0; padding: 1mm 0; }`;

/** The look of the school's A4 forms (the admission form, the online application's copy). */
export const SHEET_CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 portrait; margin: 10mm 12mm 12mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 8.8pt; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.head { display: flex; gap: 3mm; align-items: center; border-bottom: 0.5mm solid #1e3a5f; padding-bottom: 2mm; }
.head img { width: 15mm; height: 15mm; object-fit: contain; }
.head .school { font-size: 15pt; font-weight: 700; color: #1e3a5f; line-height: 1.15; }
.head .meta { font-size: 8pt; color: #444; }
.head .badge { margin-left: auto; text-align: right; flex: none; }
.head .badge b { display: inline-block; background: #1e3a5f; color: #fff; border-radius: 1.5mm; padding: 0.6mm 5mm; font-size: 12pt; }
.head .badge div { font-size: 8.5pt; font-weight: 600; margin-top: 0.8mm; }
.band { display: flex; gap: 5mm; margin-top: 3mm; border: 0.3mm solid #c5d0dc; background: #f3f6f9; border-radius: 1.5mm; padding: 2.5mm 4mm; }
.band .facts { flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 2mm 4mm; align-content: start; }
.band .facts div span { display: block; font-size: 7.5pt; color: #4a5a6b; }
.band .facts div b { font-size: 10.5pt; }
.band .facts .id { grid-column: 1 / -1; }
.band .facts .id b { font-size: 16pt; font-family: "Courier New", monospace; }
.photo { width: 27mm; height: 34mm; flex: none; border: 0.3mm solid #999; object-fit: cover; background: #fff; display: flex; align-items: center; justify-content: center; color: #999; font-size: 7.5pt; }
h2 { font-size: 9.5pt; color: #1e3a5f; margin: 3mm 0 1mm; border-bottom: 0.25mm solid #c5d0dc; padding-bottom: 0.6mm; break-after: avoid; }
table { width: 100%; border-collapse: collapse; }
.kv td { padding: 0.5mm 1.5mm 0.5mm 0; vertical-align: top; }
.kv td.k { color: #4a5a6b; width: 30mm; white-space: nowrap; }
.kv td.v { font-weight: 600; }
.grid th, .grid td { border: 0.25mm solid #c5d0dc; padding: 0.6mm 1.8mm; text-align: left; vertical-align: top; }
.grid th { background: #f3f6f9; font-weight: 600; font-size: 8.5pt; }
.grid td.n { text-align: right; width: 9mm; }
.grid td.c { width: 16mm; font-family: "Courier New", monospace; }
.grid tr { break-inside: avoid; }
.cols { display: flex; gap: 4mm; align-items: flex-start; }
.cols > table { flex: 1; }
.muted { color: #888; font-weight: 400; }
.declaration { margin-top: 3mm; font-size: 8.5pt; }
.signs { margin-top: 11mm; display: flex; justify-content: space-between; gap: 8mm; font-size: 8.5pt; break-inside: avoid; }
.signs > div { flex: 1; text-align: center; display: flex; flex-direction: column; justify-content: flex-end; }
.signs img { height: 11mm; max-width: 45mm; object-fit: contain; display: block; margin: 0 auto -1mm; }
.signs .line { border-top: 0.25mm solid #444; padding-top: 0.6mm; }
.printed { margin-top: 2mm; font-size: 7pt; color: #777; text-align: right; }
`;

export const dash = (v: string | SafeHtml | null | undefined) => (v instanceof SafeHtml ? v : v && v.trim() ? v : html`<span class="muted">—</span>`);

/** The subjects; more than 8 side by side in two tables, so the page stays one page. */
function subjectTables(o: Options): SafeHtml {
  const { data: d, labels: l, bn, number } = o;
  const table = (rows: { x: AdmissionSheetData["subjects"][number]; i: number }[]) => html`<table class="grid">
  <tr><th style="width:9mm"></th><th>${l.code}</th><th>${l.subject}</th><th style="width:26mm">${l.kind}</th></tr>
  ${rows.map(({ x, i }) => html`<tr><td class="n">${number(i + 1)}</td><td class="c">${x.code}</td><td>${bn ? x.nameBn : x.nameEn}</td><td>${l.kinds[x.kind]}</td></tr>`)}
</table>`;
  const rows = d.subjects.map((x, i) => ({ x, i }));
  if (rows.length <= 8) return table(rows);
  const half = Math.ceil(rows.length / 2);
  return html`<div class="cols">${table(rows.slice(0, half))}${table(rows.slice(half))}</div>`;
}

export function admissionSheetHtml(o: Options): string {
  const { data: d, labels: l, bn, number } = o;
  const s = d.student;
  const e = d.enrollment;
  const name = (x: { nameBn: string; nameEn: string } | null | undefined) => (x ? (bn ? x.nameBn : x.nameEn) : "");
  const meta = [d.school.address, d.school.eiin ? `${l.eiin}: ${d.school.eiin}` : null, d.school.phone ? `${l.phone}: ${d.school.phone}` : null].filter(Boolean).join(" · ");
  const phoneOf = (rel: string) => s.guardians.find((g) => g.relation === rel)?.phone ?? null;
  const blood = s.bloodGroup ? s.bloodGroup.replace("_POS", "+").replace("_NEG", "−") : null;
  const kv = (rows: [string, string | SafeHtml | null][]): SafeHtml => {
    const pairs: SafeHtml[] = [];
    for (let i = 0; i < rows.length; i += 2) {
      const [a, b] = [rows[i], rows[i + 1]];
      pairs.push(html`<tr><td class="k">${a[0]}</td><td class="v">${dash(a[1])}</td>${b ? html`<td class="k">${b[0]}</td><td class="v">${dash(b[1])}</td>` : html`<td></td><td></td>`}</tr>`);
    }
    return html`<table class="kv">${pairs}</table>`;
  };
  const parentCol = (who: "father" | "mother") => {
    const p = s[who];
    return {
      name: who === "father" ? s.fatherName : s.motherName,
      nameEn: p.nameEn,
      phone: p.dead ? null : phoneOf(who === "father" ? "FATHER" : "MOTHER"),
      nid: p.nid,
      occupation: p.occupation,
      dead: p.dead,
    };
  };
  const f = parentCol("father");
  const m = parentCol("mother");
  const parentRow = (label: string, a: string | null, b: string | null) => html`<tr><th>${label}</th><td>${dash(a)}</td><td>${dash(b)}</td></tr>`;

  const body = html`
<div class="head">
  ${d.school.logo ? html`<img src="${d.school.logo}" alt="">` : null}
  <div><div class="school">${bn ? d.school.nameBn : d.school.nameEn}</div><div class="meta">${meta}</div></div>
  <div class="badge"><b>${l.title}</b>${e ? html`<div>${l.session}: ${e.session}</div>` : null}</div>
</div>

<div class="band">
  <div class="facts">
    <div class="id"><div><span>${l.studentId}</span><b>${s.studentCode}</b></div>${o.barcodeSvg ? html`<div class="code">${trusted(o.barcodeSvg)}</div>` : null}</div>
    <div><span>${l.class}</span><b>${dash(name(e?.class))}</b></div>
    <div><span>${l.section}</span><b>${dash(e?.section)}</b></div>
    <div><span>${l.roll}</span><b>${e ? number(e.roll) : dash(null)}</b></div>
    ${e?.group ? html`<div><span>${l.group}</span><b>${name(e.group)}</b></div>` : null}
    <div><span>${l.admissionDate}</span><b>${o.date(s.admissionDate)}</b></div>
  </div>
  ${d.photo ? html`<img class="photo" src="${d.photo}" alt="">` : html`<div class="photo">${l.photo}</div>`}
</div>

<h2>${l.studentPart}</h2>
${kv([
  [l.nameBn, s.nameBn], [l.nameEn, s.nameEn],
  [l.dateOfBirth, o.date(s.dateOfBirth)], [l.birthRegNo, s.birthRegNo],
  [l.gender, o.gender(s.gender)], [l.religion, o.religion(s.religion)],
  [l.bloodGroup, blood], [l.previousSchool, s.previousSchool],
])}

<h2>${l.parentsPart}</h2>
<table class="grid">
  <tr><th style="width:32mm"></th><th>${l.father}${f.dead ? html` <span class="muted">(${l.dead})</span>` : null}</th><th>${l.mother}${m.dead ? html` <span class="muted">(${l.dead})</span>` : null}</th></tr>
  ${parentRow(l.name, f.name, m.name)}
  ${parentRow(l.nameInEnglish, f.nameEn, m.nameEn)}
  ${parentRow(l.mobile, f.phone, m.phone)}
  ${parentRow(l.nid, f.nid, m.nid)}
  ${parentRow(l.occupation, f.occupation, m.occupation)}
</table>

<h2>${l.guardiansPart}</h2>
<table class="grid">
  <tr><th>${l.name}</th><th>${l.relation}</th><th>${l.mobile}</th><th>${l.nid}</th><th>${l.occupation}</th></tr>
  ${s.guardians.map((g) => html`<tr><td>${g.name}${g.isPrimary ? html` <span class="muted">(${l.primary})</span>` : null}</td><td>${o.relation(g)}</td><td>${g.phone}</td><td>${dash(g.nid)}</td><td>${dash(g.occupation)}</td></tr>`)}
</table>

<h2>${l.addressPart}</h2>
${kv([[l.present, s.presentAddress]])}
${kv([[l.permanent, s.permanentAddress]])}

<h2>${l.subjectsPart}</h2>
${d.subjects.length ? subjectTables(o) : html`<p class="muted">${l.noSubjects}</p>`}

<p class="declaration">${l.declaration}</p>
<div class="signs">
  <div><div class="line">${l.guardianSign}</div></div>
  <div><div class="line">${l.teacherSign}</div></div>
  <div>${d.school.signature ? html`<img src="${d.school.signature}" alt="">` : null}<div class="line">${l.headSign}</div></div>
</div>
<p class="printed">${l.printed}</p>`;

  return html`<!doctype html><html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(SHEET_CSS)}${trusted(ID_CSS)}</style></head><body>${body}</body></html>`.toString();
}
