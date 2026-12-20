// The online application as a printed A4 form: the school's head, the application number in a
// band with the class and the photo (and the number as a barcode, for the office's scanner), then the child, the SSC result (class 11), the parents,
// the guardian and the addresses, the fee, and lines for the guardian's and the office's signature.
import "server-only";
import type { ApplicationSheetData } from "@/server/admission/application-sheet";
import { html, trusted } from "../html";
import { dash, SHEET_CSS } from "./admission-sheet";

export type ApplicationSheetLabels = {
  title: string; session: string; eiin: string; phone: string; appNo: string; class: string; group: string; appliedOn: string; examRoll: string; fee: string; photo: string;
  childPart: string; subjects: string; fourthSubject: string; nameBn: string; nameEn: string; dateOfBirth: string; birthRegNo: string; gender: string; religion: string; prevSchool: string;
  sscPart: string; sscBoardYear: string; sscRollReg: string; sscGpa: string;
  parentsPart: string; father: string; mother: string; name: string; nameInEnglish: string; mobile: string; nid: string; occupation: string; dead: string;
  guardianPart: string; guardian: string; relation: string; addressPart: string; present: string; permanent: string; same: string;
  declaration: string; guardianSign: string; officeSign: string; keep: string; printed: string;
};

type Options = {
  data: ApplicationSheetData;
  labels: ApplicationSheetLabels;
  bn: boolean;
  fontCss: string;
  number: (n: number) => string;
  date: (ymd: string) => string;
  when: (d: Date) => string;
  feeText: string; // "৳৫০০ · পরিশোধিত (বিকাশ)", made by the caller
  barcodeSvg?: string | null; // the application number as Code 128 (made by the caller from our own bars)
  gender: (g: string) => string;
  religion: (r: string) => string;
  relation: (r: string) => string;
  board: (b: string) => string;
};

// the number and its barcode side by side; the barcode keeps its white margin for the scanner
const ID_CSS = `.band .facts .id { display: flex; align-items: center; justify-content: space-between; gap: 4mm; } .band .facts .id .code { background: #fff; line-height: 0; padding: 1mm 0; }`;

export function applicationSheetHtml(o: Options): string {
  const { data: d, labels: l, bn } = o;
  const a = d.a;
  const subjects = d.subjects?.[bn ? "bn" : "en"] ?? null; // T10.10: the elective and 4th subjects
  const name = (x: { nameBn: string; nameEn: string } | null | undefined) => (x ? (bn ? x.nameBn : x.nameEn) : "");
  const meta = [d.school.address, d.school.eiin ? `${l.eiin}: ${d.school.eiin}` : null, d.school.phone ? `${l.phone}: ${d.school.phone}` : null].filter(Boolean).join(" · ");
  const kv = (rows: [string, string | null][]) => {
    const out = [];
    for (let i = 0; i < rows.length; i += 2) {
      const [x, y] = [rows[i], rows[i + 1]];
      out.push(html`<tr><td class="k">${x[0]}</td><td class="v">${dash(x[1])}</td>${y ? html`<td class="k">${y[0]}</td><td class="v">${dash(y[1])}</td>` : html`<td></td><td></td>`}</tr>`);
    }
    return html`<table class="kv">${out}</table>`;
  };
  // a parent who is the guardian gave their mobile as the guardian's
  const parent = (who: "father" | "mother") => {
    const x = who === "father"
      ? { name: a.fatherName, en: a.fatherNameEn, phone: a.fatherPhone, nid: a.fatherNid, work: a.fatherOccupation, dead: a.fatherDead, rel: "FATHER" }
      : { name: a.motherName, en: a.motherNameEn, phone: a.motherPhone, nid: a.motherNid, work: a.motherOccupation, dead: a.motherDead, rel: "MOTHER" };
    return { ...x, phone: x.dead ? null : a.guardianRelation === x.rel ? a.phone : x.phone };
  };
  const f = parent("father");
  const m = parent("mother");
  const prow = (label: string, x: string | null, y: string | null) => html`<tr><th>${label}</th><td>${dash(x)}</td><td>${dash(y)}</td></tr>`;
  const other = a.guardianRelation === "OTHER";
  const guardianName = other ? a.guardianName : a.guardianRelation === "FATHER" ? a.fatherName : a.motherName;

  const body = html`
<div class="head">
  ${d.school.logo ? html`<img src="${d.school.logo}" alt="">` : null}
  <div><div class="school">${bn ? d.school.nameBn : d.school.nameEn}</div><div class="meta">${meta}</div></div>
  <div class="badge"><b>${l.title}</b><div>${a.circular.title}</div><div>${l.session}: ${a.circular.session.name}</div></div>
</div>

<div class="band">
  <div class="facts">
    <div class="id"><div><span>${l.appNo}</span><b>${a.appNo}</b></div>${o.barcodeSvg ? html`<div class="code">${trusted(o.barcodeSvg)}</div>` : null}</div>
    <div><span>${l.class}</span><b>${name(a.seat.class)}</b></div>
    ${a.group ? html`<div><span>${l.group}</span><b>${name(a.group)}</b></div>` : null}
    <div><span>${l.appliedOn}</span><b>${o.when(a.createdAt)}</b></div>
    ${a.examRoll !== null ? html`<div><span>${l.examRoll}</span><b>${o.number(a.examRoll)}</b></div>` : null}
    <div style="grid-column: span 2"><span>${l.fee}</span><b>${o.feeText}</b></div>
  </div>
  ${d.photo ? html`<img class="photo" src="${d.photo}" alt="">` : html`<div class="photo">${l.photo}</div>`}
</div>

<h2>${l.childPart}</h2>
${kv([
  [l.nameBn, a.nameBn], [l.nameEn, a.nameEn],
  [l.dateOfBirth, o.date(a.dateOfBirth)], [l.birthRegNo, a.birthRegNo],
  [l.gender, o.gender(a.gender)], [l.religion, o.religion(a.religion)],
  [l.prevSchool, [a.prevSchool, a.prevClass].filter(Boolean).join(", ") || null],
  ...(subjects ? ([[l.subjects, subjects.main], [l.fourthSubject, subjects.fourth]] as [string, string | null][]) : []),
])}

${a.sscRoll
  ? html`<h2>${l.sscPart}</h2>${kv([
      [l.sscBoardYear, `${a.sscBoard ? o.board(a.sscBoard) : ""}, ${a.sscYear ?? ""}`], [l.sscRollReg, `${a.sscRoll} / ${a.sscRegNo ?? ""}`],
      [l.sscGpa, a.sscGpa],
    ])}`
  : null}

<h2>${l.parentsPart}</h2>
<table class="grid">
  <tr><th style="width:32mm"></th><th>${l.father}${f.dead ? html` <span class="muted">(${l.dead})</span>` : null}</th><th>${l.mother}${m.dead ? html` <span class="muted">(${l.dead})</span>` : null}</th></tr>
  ${prow(l.name, f.name, m.name)}
  ${prow(l.nameInEnglish, f.en, m.en)}
  ${prow(l.mobile, f.phone, m.phone)}
  ${prow(l.nid, f.nid, m.nid)}
  ${prow(l.occupation, f.work, m.work)}
</table>

<h2>${l.guardianPart}</h2>
${kv([
  [l.guardian, guardianName], [l.relation, other ? (a.guardianLabel ?? o.relation("OTHER")) : o.relation(a.guardianRelation)],
  [l.mobile, a.phone], ...(other ? ([[l.nid, a.guardianNid], [l.occupation, a.guardianOccupation]] as [string, string | null][]) : []),
])}

<h2>${l.addressPart}</h2>
${kv([[l.present, a.address]])}
${kv([[l.permanent, a.permanentAddress ?? l.same]])}

<p class="declaration">${l.declaration}</p>
<div class="signs">
  <div><div class="line">${l.guardianSign}</div></div>
  <div></div>
  <div><div class="line">${l.officeSign}</div></div>
</div>
<p class="printed">${l.keep}<br>${l.printed}</p>`;

  return html`<!doctype html><html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(SHEET_CSS)}${trusted(ID_CSS)}</style></head><body>${body}</body></html>`.toString();
}
