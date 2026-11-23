// The Personal Data Sheet (PDS, T11.4) of a teacher or staff member as A4: the school's head, a band
// with the name, designation and photo, then the parts in order, and the signatures. The words
// come from the caller (`t`), so the template stays free of next-intl; every value is escaped.
import "server-only";
import type { PdsData } from "@/server/staff/pds";
import { html, trusted, type SafeHtml } from "../html";
import { dash, SHEET_CSS } from "./admission-sheet";

type Options = {
  data: PdsData;
  bn: boolean;
  fontCss: string;
  t: (key: string, values?: Record<string, string | number>) => string;
  number: (n: number) => string;
  date: (ymd: string | null) => string | null;
  printed: string;
};

const BLOOD: Record<string, string> = { A_POS: "A+", A_NEG: "A−", B_POS: "B+", B_NEG: "B−", AB_POS: "AB+", AB_NEG: "AB−", O_POS: "O+", O_NEG: "O−" };

export function pdsHtml(o: Options): string {
  const { data: d, t, bn } = o;
  const p = d.p;
  const s = d.summary;
  const name = (x: { nameBn: string | null; nameEn: string } | null | undefined) => (x ? (bn ? (x.nameBn ?? x.nameEn) : x.nameEn) : null);
  const meta = [d.school.address, d.school.eiin ? `EIIN: ${d.school.eiin}` : null, d.school.phone].filter(Boolean).join(" · ");
  const span = (x: { years: number; months: number } | null) => (x ? t("span", { y: x.years, m: x.months }) : null);
  const kv = (rows: [string, string | SafeHtml | null][]) => {
    const out: SafeHtml[] = [];
    for (let i = 0; i < rows.length; i += 2) {
      const [x, y] = [rows[i], rows[i + 1]];
      out.push(html`<tr><td class="k">${x[0]}</td><td class="v">${dash(x[1])}</td>${y ? html`<td class="k">${y[0]}</td><td class="v">${dash(y[1])}</td>` : html`<td></td><td></td>`}</tr>`);
    }
    return html`<table class="kv">${out}</table>`;
  };
  const result = (e: PdsData["p"]["educations"][number]) =>
    e.resultKind === "DIVISION" ? t("divisionN", { n: Number(e.result) })
      : e.resultKind === "CLASS" ? t("classN", { n: Number(e.result) })
        : e.resultKind === "GPA" ? `GPA ${e.result}` : e.resultKind === "CGPA" ? `CGPA ${e.result} / ${o.number(e.outOf ?? 4)}` : e.result;
  const period = (from: string | null, to: string | null) => [o.date(from), to ? o.date(to) : from ? t("tillNow") : null].filter(Boolean).join(" – ") || null;
  const teacher = p.category === "TEACHER";
  const none = (cols: number) => html`<tr><td colspan="${String(cols)}" class="muted">—</td></tr>`;

  const body = html`
<div class="head">
  ${d.school.logo ? html`<img src="${d.school.logo}" alt="">` : null}
  <div><div class="school">${bn ? d.school.nameBn : d.school.nameEn}</div><div class="meta">${meta}</div></div>
  <div class="badge"><b>${t("title")}</b><div>${t(`category.${p.category}`)}</div></div>
</div>

<div class="band">
  <div class="facts">
    <div class="id"><span>${t("f.name")}</span><b style="font-family:inherit">${name(p)}</b>${bn && p.nameBn ? html`<div>${p.nameEn}</div>` : null}</div>
    <div><span>${t("f.designation")}</span><b>${p.designation}</b></div>
    <div><span>${t("f.phone")}</span><b>${p.phone}</b></div>
    <div><span>${t("f.email")}</span><b>${dash(p.email)}</b></div>
    ${p.indexNo ? html`<div><span>${t("f.indexNo")}</span><b>${p.indexNo}</b></div>` : null}
    ${p.grade ? html`<div><span>${t("f.grade")}</span><b>${p.grade}</b></div>` : null}
  </div>
  ${d.photo ? html`<img class="photo" src="${d.photo}" alt="">` : html`<div class="photo">${t("photo")}</div>`}
</div>

<h2>${t("part.personal")}</h2>
${kv([
  [t("f.fatherName"), p.fatherName], [t("f.motherName"), p.motherName],
  [t("f.dateOfBirth"), o.date(p.dateOfBirth)], [t("age"), s.age === null ? null : t("years", { n: s.age })],
  [t("f.gender"), p.gender ? t(`genders.${p.gender}`) : null], [t("f.religion"), p.religion ? t(`religions.${p.religion}`) : null],
  [t("f.bloodGroup"), p.bloodGroup ? BLOOD[p.bloodGroup] : null], [t("f.maritalStatus"), p.maritalStatus ? t(`marital.${p.maritalStatus}`) : null],
  [t("f.nid"), p.nid], [t("f.tin"), p.tin],
])}
${kv([[t("f.presentAddress"), p.presentAddress]])}
${kv([[t("f.permanentAddress"), p.permanentAddress]])}
${kv([[t("emergency"), p.emergencyName ? `${p.emergencyName}${p.emergencyRelation ? ` (${p.emergencyRelation})` : ""}, ${p.emergencyPhone ?? ""}` : null]])}

<h2>${t("part.job")}</h2>
${kv([
  [t("f.employmentType"), p.employmentType ? t(`employment.${p.employmentType}`) : null], [t("f.joiningDate"), o.date(p.joiningDate)],
  [t("f.firstJoiningDate"), o.date(p.firstJoiningDate)], [t("service"), span(s.service)],
  [t("retirement"), o.date(s.retirement)], [t("leftLabel"), s.retired ? t("retired") : span(s.left)],
  ...(teacher
    ? ([
        [t("f.mainSubjectId"), p.mainSubject ? name({ nameBn: p.mainSubject.nameBn, nameEn: p.mainSubject.nameEn }) : null],
        [t("f.mpo"), p.mpo ? (p.mpoDate ? t("mpoSince", { date: o.date(p.mpoDate) ?? "" }) : t("yes")) : t("no")],
        [t("f.ntrcaRegNo"), p.ntrcaRegNo], [t("ntrca"), [p.ntrcaYear ? o.number(p.ntrcaYear) : null, p.ntrcaSubject].filter(Boolean).join(", ") || null],
      ] as [string, string | null][])
    : []),
])}
${teacher && (d.teaching.classTeacher.length || d.teaching.subjects.length)
  ? kv([[t("teaching"), [
      ...d.teaching.classTeacher.map((a) => `${t("classTeacherOf")}: ${name({ nameBn: a.section.class.nameBn, nameEn: a.section.class.nameEn })} ${a.section.name}`),
      ...d.teaching.subjects.map((a) => `${name({ nameBn: a.section.class.nameBn, nameEn: a.section.class.nameEn })} ${a.section.name} · ${name({ nameBn: a.subject.nameBn, nameEn: a.subject.nameEn })}`),
    ].join("; ")]])
  : null}

<h2>${t("part.education")}</h2>
<table class="grid">
  <tr><th>${t("f.exam")}</th><th>${t("f.subject")}</th><th>${t("f.institution")}</th><th>${t("f.year")}</th><th>${t("f.result")}</th></tr>
  ${p.educations.length ? p.educations.map((e) => html`<tr><td>${e.exam}</td><td>${dash(e.subject)}</td><td>${e.institution}</td><td class="n">${o.number(e.year).replace(/[,٬]/g, "")}</td><td>${result(e)}</td></tr>`) : none(5)}
</table>

<h2>${t("part.training")}</h2>
<table class="grid">
  <tr><th>${t("f.title")}</th><th>${t("f.organizer")}</th><th>${t("period")}</th></tr>
  ${p.trainings.length ? p.trainings.map((x) => html`<tr><td>${x.title}</td><td>${dash(x.organizer)}</td><td>${dash([period(x.fromDate, x.toDate), x.days ? t("daysN", { n: x.days }) : null].filter(Boolean).join(" · ") || null)}</td></tr>`) : none(3)}
</table>

<h2>${t("part.experience")}</h2>
<table class="grid">
  <tr><th>${t("f.institution")}</th><th>${t("f.designation")}</th><th>${t("period")}</th></tr>
  ${p.experiences.length ? p.experiences.map((x) => html`<tr><td>${x.institution}</td><td>${x.designation}</td><td>${dash(period(x.fromDate, x.toDate))}</td></tr>`) : none(3)}
</table>

<h2>${t("part.bank")}</h2>
${kv([
  [t("f.bankName"), p.bankName], [t("f.bankBranch"), p.bankBranch],
  [t("f.bankAccountName"), p.bankAccountName], [t("f.bankAccountNo"), p.bankAccountLast4 ? `••••${p.bankAccountLast4}` : null],
  [t("f.bankRouting"), p.bankRouting],
])}

<p class="declaration">${t("declaration")}</p>
<div class="signs">
  <div><div class="line">${t("staffSign")}</div></div>
  <div></div>
  <div>${d.school.signature ? html`<img src="${d.school.signature}" alt="">` : null}<div class="line">${t("headSign")}</div></div>
</div>
<p class="printed">${t("printed")}: ${o.printed}</p>`;

  return html`<!doctype html><html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(SHEET_CSS)}</style></head><body>${body}</body></html>`.toString();
}
