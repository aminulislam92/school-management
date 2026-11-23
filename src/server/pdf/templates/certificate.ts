// A certificate from the register (T13.3: the transfer certificate; T13.4: the testimonial; T13.5:
// the studying and character certificates; T13.6: a teacher's or staff member's experience and
// service certificates) as an A4 page: the school's
// letterhead, the number and date, the title, the text with the student's details filled in, a
// small table of the facts, the QR that checks it (/verify/<code>), and the head's signature.
// A second print says "duplicate" (অনুলিপি) across the page, a cancelled one "cancelled". The
// words come from the caller (`t`), so the template stays free of next-intl; every value is
// escaped. The details come from the certificate's own copy (`data`), never from today's record.
import "server-only";
import { type CustomTexts, fillText } from "@/server/certificates/certificate-text";
import { html, trusted, type SafeHtml } from "../html";

export type CertificateSchool = {
  nameBn: string; nameEn: string; eiin: string | null; phone: string | null; address: string; logo: string | null; signature: string | null;
  /** T13.7 the letterhead, in the page's language: a line under the name, who signs (else "head teacher") */
  note?: string | null; signer?: string | null;
};
type Named = { nameBn: string; nameEn: string } | null;

/** What a TC keeps (src/server/students/leaving.ts). */
export type TcData = {
  studentCode: string; nameBn: string; nameEn: string; fatherName: string | null; motherName: string | null; fatherNameEn: string | null; motherNameEn: string | null;
  dateOfBirth: string; admissionDate: string; leftOn: string; reason: string; conduct: string | null;
  class: Named; section: string | null; roll: number | null; group: Named; session: string | null; duesCleared: boolean;
};

/** What a testimonial keeps (src/server/certificates/testimonial.ts). */
export type TestimonialData = {
  studentCode: string; nameBn: string; nameEn: string; fatherName: string | null; motherName: string | null; fatherNameEn: string | null; motherNameEn: string | null;
  dateOfBirth: string; exam: string; year: number; board: string; roll: string; regNo: string; session: string; group: string; gpa: string; conduct: string | null;
};

/** What a studying or character certificate keeps (src/server/certificates/attestation.ts). */
export type AttestationData = {
  studentCode: string; nameBn: string; nameEn: string; fatherName: string | null; motherName: string | null; fatherNameEn: string | null; motherNameEn: string | null;
  dateOfBirth: string; admissionDate: string; studying: boolean;
  class: Named; section: string | null; roll: number | null; group: Named; session: string | null; purpose: string | null; conduct: string | null;
};

/** What a staff member's experience or service certificate keeps (src/server/certificates/staff-certificate.ts). */
export type StaffCertificateData = {
  nameBn: string | null; nameEn: string; fatherName: string | null; motherName: string | null; dateOfBirth: string | null;
  designation: string; teacher: boolean; employmentType: string | null; indexNo: string | null; mainSubject: Named;
  joiningDate: string; until: string | null; working: boolean; years: number; months: number; purpose: string | null; conduct: string | null;
};

type Options = (
  | { kind: "TC"; data: TcData }
  | { kind: "TESTIMONIAL"; data: TestimonialData }
  | { kind: "STUDYING" | "CHARACTER"; data: AttestationData }
  | { kind: "STAFF_EXPERIENCE" | "STAFF_SERVICE"; data: StaffCertificateData }
) & {
  number: string;
  /** T13.7 the school's own main sentence(s), as kept with the certificate (else the default wording) */
  custom?: CustomTexts | null;
  issuedAt: string; // YYYY-MM-DD (Dhaka)
  school: CertificateSchool;
  qrSvg: string;
  verifyUrl: string;
  duplicate: boolean;
  cancelled: boolean;
  bn: boolean;
  fontCss: string;
  t: (key: string, values?: Record<string, string | number>) => string;
  date: (ymd: string) => string;
  number_: (n: number) => string;
  /** "5.00" → "৫.০০" in the page's digits */
  gpa: (gpa: string) => string;
};

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 portrait; margin: 14mm 16mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 11pt; line-height: 1.55; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { position: relative; min-height: 265mm; border: 0.6mm double #1e3a5f; padding: 9mm 11mm 8mm; display: flex; flex-direction: column; }
.head { text-align: center; border-bottom: 0.4mm solid #1e3a5f; padding-bottom: 3mm; }
.head img { width: 18mm; height: 18mm; object-fit: contain; display: block; margin: 0 auto 1.5mm; }
.head .school { font-size: 18pt; font-weight: 700; color: #1e3a5f; line-height: 1.2; }
.head .meta { font-size: 9pt; color: #444; }
.head .note { font-size: 9.5pt; color: #1e3a5f; }
.row { display: flex; justify-content: space-between; margin-top: 4mm; font-size: 10pt; }
.title { text-align: center; margin: 7mm 0 6mm; }
.title b { display: inline-block; font-size: 17pt; color: #1e3a5f; border-bottom: 0.5mm solid #1e3a5f; padding: 0 4mm 0.5mm; }
.title div { font-size: 10pt; color: #444; margin-top: 1mm; }
.text { text-align: justify; font-size: 11.5pt; line-height: 1.95; }
.text b { font-weight: 700; }
.facts { width: 100%; border-collapse: collapse; margin-top: 6mm; font-size: 10pt; }
.facts td { border: 0.25mm solid #c5d0dc; padding: 1.2mm 2.5mm; }
.facts td.k { background: #f3f6f9; color: #4a5a6b; width: 32mm; white-space: nowrap; }
.wish { margin-top: 6mm; font-size: 11.5pt; }
.foot { margin-top: auto; padding-top: 10mm; display: flex; justify-content: space-between; align-items: flex-end; }
.qr { text-align: center; font-size: 7.5pt; color: #444; width: 34mm; }
.qr svg { width: 24mm; height: 24mm; display: block; margin: 0 auto 1mm; }
.qr .url { overflow-wrap: anywhere; }
.sign { text-align: center; width: 55mm; font-size: 10pt; }
.sign img { height: 14mm; max-width: 50mm; object-fit: contain; display: block; margin: 0 auto; }
.sign .line { border-top: 0.3mm solid #333; padding-top: 1mm; margin-top: 1mm; }
.mark { position: absolute; top: 42%; left: 0; right: 0; text-align: center; transform: rotate(-24deg); font-size: 64pt; font-weight: 700; color: rgba(185, 28, 28, 0.13); pointer-events: none; }
.mark.dup { color: rgba(30, 58, 95, 0.1); }
`;

const named = (x: Named, bn: boolean) => (x ? (bn ? x.nameBn : x.nameEn) : null);
const DASH = "—";

/** A sentence from the messages with its details in bold: each value escaped, then put in place. */
const mark = (v: string) => `\u0000${v.replace(/[\u0000\u0001]/g, "")}\u0001`;
function bolden(text: string): SafeHtml {
  const parts = String(html`${text}`).split(/\u0000|\u0001/);
  return trusted(parts.map((p, i) => (i % 2 ? `<b>${p}</b>` : p)).join(""));
}
function richText(o: Options, key: string, values: Record<string, string>): SafeHtml {
  return bolden(o.t(key, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, mark(v)]))));
}
/** The main sentence: the school's own for this variant and language (T13.7), else the message. */
function mainText(o: Options, key: string, values: Record<string, string>): SafeHtml {
  const own = o.custom?.[key.split(".")[1]]?.[o.bn ? "bn" : "en"];
  return own ? bolden(fillText(own.replace(/[\u0000\u0001]/g, ""), values, mark)) : richText(o, key, values);
}

/** Name, father and mother in the page's language (the other spelling when that one is missing). */
function people(d: { nameBn: string; nameEn: string; fatherName: string | null; motherName: string | null; fatherNameEn: string | null; motherNameEn: string | null }, bn: boolean) {
  return {
    name: bn ? d.nameBn : d.nameEn,
    father: (bn ? d.fatherName : d.fatherNameEn || d.fatherName) || DASH,
    mother: (bn ? d.motherName : d.motherNameEn || d.motherName) || DASH,
  };
}

function staffBody(o: Options & { kind: "STAFF_EXPERIENCE" | "STAFF_SERVICE" }): SafeHtml {
  const { data: d, t, bn } = o;
  const k = o.kind === "STAFF_SERVICE" ? "staffService" : "staffExperience";
  const values = {
    name: (bn ? d.nameBn : d.nameEn) || d.nameEn, father: d.fatherName || DASH, mother: d.motherName || DASH, designation: d.designation,
    type: d.employmentType ? t(`employment.${d.employmentType}`) : t("employment.none"), joined: o.date(d.joiningDate),
    until: d.until ? o.date(d.until) : DASH, length: t("staff.length", { years: d.years, months: d.months }),
  };
  // an experience certificate for someone still working says "is working", for one who left "worked"
  const key = o.kind === "STAFF_SERVICE" ? "staffService.text" : d.working ? "staffExperience.textNow" : "staffExperience.textBefore";
  const subject = d.mainSubject ? named(d.mainSubject, bn) : null;
  return html`
<div class="title"><b>${t(`${k}.title`)}</b><div>${t(`${k}.subtitle`)}</div></div>
<p class="text">${mainText(o, key, values)} ${subject ? richText(o, "staff.subject", { subject }) : null} ${d.indexNo ? richText(o, "staff.index", { index: d.indexNo }) : null} ${richText(o, "staff.conduct", { conduct: d.conduct || t("staff.conductDefault") })} ${d.purpose ? richText(o, "purpose", { purpose: d.purpose }) : null}</p>
<table class="facts">
  <tr><td class="k">${t("staff.designation")}</td><td>${d.designation}</td><td class="k">${t("staff.type")}</td><td>${values.type}</td></tr>
  <tr><td class="k">${t("staff.joined")}</td><td>${values.joined}</td><td class="k">${t(d.working ? "staff.lengthNow" : "staff.until")}</td><td>${d.working ? values.length : values.until}</td></tr>
  ${d.dateOfBirth || d.indexNo ? html`<tr><td class="k">${t("staff.dob")}</td><td>${d.dateOfBirth ? o.date(d.dateOfBirth) : DASH}</td><td class="k">${t("staff.indexNo")}</td><td>${d.indexNo ?? DASH}</td></tr>` : null}
  ${d.nameBn ? html`<tr><td class="k">${t("nameOther")}</td><td colspan="3">${bn ? d.nameEn : d.nameBn}</td></tr>` : null}
</table>
<p class="wish">${t("staff.wish")}</p>`;
}

function testimonialBody(o: Options & { kind: "TESTIMONIAL" }): SafeHtml {
  const { data: d, t, bn } = o;
  const who = people(d, bn);
  const rich = mainText(o, "testimonial.text", {
    ...who, dob: o.date(d.dateOfBirth), exam: t(`exams.${d.exam}`), year: o.number_(d.year), board: t(`boards.${d.board}`), group: d.group,
    gpa: o.gpa(d.gpa), roll: d.roll, reg: d.regNo, session: d.session, conduct: d.conduct || t("tc.conductDefault"),
  });
  return html`
<div class="title"><b>${t("testimonial.title")}</b><div>${t("testimonial.subtitle")}</div></div>
<p class="text">${rich}</p>
<table class="facts">
  <tr><td class="k">${t("exam")}</td><td>${t(`exams.${d.exam}`)} ${o.number_(d.year)}</td><td class="k">${t("board")}</td><td>${t(`boards.${d.board}`)}</td></tr>
  <tr><td class="k">${t("roll")}</td><td>${d.roll}</td><td class="k">${t("regNo")}</td><td>${d.regNo}</td></tr>
  <tr><td class="k">${t("group")}</td><td>${d.group}</td><td class="k">GPA</td><td>${o.gpa(d.gpa)}</td></tr>
  <tr><td class="k">${t("nameOther")}</td><td colspan="3">${bn ? d.nameEn : d.nameBn}</td></tr>
</table>
<p class="wish">${t("tc.wish")}</p>`;
}

function attestationBody(o: Options & { kind: "STUDYING" | "CHARACTER" }): SafeHtml {
  const { data: d, t, bn } = o;
  const who = people(d, bn);
  const k = o.kind === "STUDYING" ? "studying" : "character";
  const values = {
    ...who, dob: o.date(d.dateOfBirth), class: named(d.class, bn) ?? DASH, section: d.section ?? DASH, roll: d.roll === null ? DASH : o.number_(d.roll),
    session: d.session ?? DASH, code: d.studentCode, admitted: o.date(d.admissionDate), conduct: d.conduct || t("tc.conductDefault"),
  };
  // a character certificate for a former student says "was", for one studying "is"
  const rich = mainText(o, o.kind === "STUDYING" ? "studying.text" : d.studying ? "character.textNow" : "character.textBefore", values);
  return html`
<div class="title"><b>${t(`${k}.title`)}</b><div>${t(`${k}.subtitle`)}</div></div>
<p class="text">${rich} ${d.purpose ? richText(o, "purpose", { purpose: d.purpose }) : null}</p>
<table class="facts">
  <tr><td class="k">${t("studentId")}</td><td>${d.studentCode}</td><td class="k">${t("session")}</td><td>${d.session ?? DASH}</td></tr>
  <tr><td class="k">${t("class")}</td><td>${named(d.class, bn) ?? DASH}${d.section ? ` · ${d.section}` : ""}</td><td class="k">${t("group")}</td><td>${named(d.group, bn) ?? DASH}</td></tr>
  <tr><td class="k">${t("nameOther")}</td><td colspan="3">${bn ? d.nameEn : d.nameBn}</td></tr>
</table>
<p class="wish">${t("tc.wish")}</p>`;
}

function tcBody(o: Options & { kind: "TC" }): SafeHtml {
  const { data: d, t, bn } = o;
  const dash = DASH;
  const who = people(d, bn);
  const cls = named(d.class, bn) ?? dash;
  const rich = mainText(o, "tc.text", {
    ...who, dob: o.date(d.dateOfBirth), class: cls, section: d.section ?? dash,
    roll: d.roll === null ? dash : o.number_(d.roll), session: d.session ?? dash, admitted: o.date(d.admissionDate), left: o.date(d.leftOn),
    reason: d.reason, conduct: d.conduct || t("tc.conductDefault"),
  });
  return html`
<div class="title"><b>${t("tc.title")}</b><div>${t("tc.subtitle")}</div></div>
<p class="text">${rich} ${d.duesCleared ? t("tc.duesCleared") : null}</p>
<table class="facts">
  <tr><td class="k">${t("studentId")}</td><td>${d.studentCode}</td><td class="k">${t("session")}</td><td>${d.session ?? dash}</td></tr>
  <tr><td class="k">${t("class")}</td><td>${cls}${d.section ? ` · ${d.section}` : ""}</td><td class="k">${t("group")}</td><td>${named(d.group, bn) ?? dash}</td></tr>
  <tr><td class="k">${t("nameOther")}</td><td colspan="3">${bn ? d.nameEn : d.nameBn}</td></tr>
</table>
<p class="wish">${t("tc.wish")}</p>`;
}

function bodyOf(o: Options): SafeHtml {
  switch (o.kind) {
    case "TC": return tcBody(o);
    case "TESTIMONIAL": return testimonialBody(o);
    case "STUDYING": case "CHARACTER": return attestationBody(o);
    case "STAFF_EXPERIENCE": case "STAFF_SERVICE": return staffBody(o);
  }
}

export function certificateHtml(o: Options): string {
  const { school: s, t, bn } = o;
  const meta = [s.address, s.eiin ? `EIIN: ${s.eiin}` : null, s.phone].filter(Boolean).join(" · ");
  const body = html`
<div class="page">
  ${o.cancelled ? html`<div class="mark">${t("cancelledMark")}</div>` : o.duplicate ? html`<div class="mark dup">${t("duplicateMark")}</div>` : null}
  <div class="head">
    ${s.logo ? html`<img src="${s.logo}" alt="">` : null}
    <div class="school">${bn ? s.nameBn : s.nameEn}</div>
    ${s.note ? html`<div class="note">${s.note}</div>` : null}
    <div class="meta">${meta}</div>
  </div>
  <div class="row"><span>${t("number")}: <b>${o.number}</b></span><span>${t("date")}: <b>${o.date(o.issuedAt)}</b></span></div>
  ${bodyOf(o)}
  <div class="foot">
    <div class="qr">${trusted(o.qrSvg)}<div>${t("scan")}</div><div class="url">${o.verifyUrl}</div></div>
    <div class="sign">
      ${s.signature ? html`<img src="${s.signature}" alt="">` : html`<div style="height:14mm"></div>`}
      <div class="line">${s.signer || t("headTeacher")}</div>
      <div>${bn ? s.nameBn : s.nameEn}</div>
    </div>
  </div>
</div>`;
  return String(html`<!doctype html>
<html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>${body}</body></html>`);
}
