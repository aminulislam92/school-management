// The admission test's seat plan and attendance sheet (T10.7) as PDF, A4 portrait.
//   plan        page 1: every room with its roll numbers (for the office), then one page per
//               room for its door: seat, roll, name, application number
//   attendance  one page (or more) per room for the invigilator: seat, roll, name and a
//               signature box — one per subject when the test has subjects — and at the foot
//               present / absent and the invigilator's signature
import "server-only";
import type { ExamSeatPlanData } from "@/server/admission/admission-exam";
import { rollRanges } from "@/server/services/seat-plan";
import { html, trusted, type SafeHtml } from "../html";

export type AdmissionSeatPlanLabels = {
  plan: string; attendance: string; summary: string; room: string; seats: string; rolls: string; seat: string; roll: string; name: string; appNo: string;
  signature: string; present: string; absent: string; invigilator: string; when: string; where: string; class: string; printed: string; noSeat: string;
  short: string; count: (n: number) => string;
};

type Options = {
  data: ExamSeatPlanData;
  kind: "plan" | "attendance";
  labels: AdmissionSeatPlanLabels;
  bn: boolean;
  fontCss: string;
  number: (n: number) => string;
  when: string; // the test's date and time, made by the caller in Dhaka time
  printed: string;
};

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 portrait; margin: 11mm 12mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 9.5pt; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { page-break-after: always; }
.page:last-child { page-break-after: auto; }
.school { text-align: center; font-size: 14pt; font-weight: 700; color: #14532d; }
.title { text-align: center; font-size: 11pt; font-weight: 600; margin-top: 0.5mm; }
.sub { text-align: center; color: #444; font-size: 9pt; margin-top: 0.5mm; }
.room-name { text-align: center; font-size: 24pt; font-weight: 700; margin: 2mm 0 1mm; }
.short { margin-top: 2mm; text-align: center; color: #b91c1c; font-weight: 600; }
table { width: 100%; border-collapse: collapse; margin-top: 3mm; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
th { background: #eef5f0; color: #14532d; font-weight: 600; text-align: left; padding: 1mm 2mm; border: 0.2mm solid #b7cbbd; }
td { padding: 0.8mm 2mm; border: 0.2mm solid #ccc; vertical-align: top; }
.att td { height: 9mm; vertical-align: middle; }
td.n { text-align: center; font-variant-numeric: tabular-nums; width: 13mm; }
td.code { font-family: monospace; width: 26mm; }
td.sign { width: 24mm; }
.foot { margin-top: 3mm; text-align: right; font-size: 7.5pt; color: #777; }
.tally { margin-top: 6mm; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid; }
.tally .box { border: 0.2mm solid #999; padding: 2mm 3mm; min-width: 32mm; }
.tally .line { border-top: 0.2mm solid #333; padding-top: 1mm; min-width: 55mm; text-align: center; }
`;

export function admissionSeatPlanHtml(o: Options): string {
  const { data: d, labels: l, bn } = o;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const title = o.kind === "plan" ? l.plan : l.attendance;
  const head = html`<div class="school">${name(d.school)}</div>
  <div class="title">${title} · ${d.title}</div>
  <div class="sub">${l.class}: ${name(d.class)} · ${l.when}: ${o.when}${d.exam.place ? ` · ${l.where}: ${d.exam.place}` : ""}</div>`;
  const inRoom = (room: string) => d.rows.filter((r) => r.place?.room === room).sort((a, b) => a.place!.seat - b.place!.seat);
  const ranges = (rolls: number[]) => rollRanges(rolls).map(([a, b]) => (a === b ? o.number(a) : `${o.number(a)}–${o.number(b)}`)).join(", ");
  const rooms = d.rooms.filter((r) => inRoom(r.name).length > 0);
  const unseated = d.rows.filter((r) => !r.place);
  const childName = (r: ExamSeatPlanData["rows"][number]) => html`${bn ? r.nameBn : r.nameEn}${r.group ? ` (${name(r.group)})` : ""}`;

  const pages: SafeHtml[] = [];
  if (o.kind === "plan") {
    pages.push(html`<section class="page">
  ${head}
  <p class="sub">${l.summary} · ${l.count(d.rows.length)}</p>
  ${d.short ? html`<p class="short">${l.short}</p>` : null}
  <table>
    <thead><tr><th>${l.room}</th><th>${l.seats}</th><th>${l.rolls}</th></tr></thead>
    ${d.rooms.map((r) => {
      const seats = inRoom(r.name);
      return html`<tr><td><b>${r.name}</b></td><td class="n">${o.number(seats.length)} / ${o.number(r.seats)}</td><td>${ranges(seats.map((s) => s.roll))}</td></tr>`;
    })}
    ${unseated.length ? html`<tr><td><b>${l.noSeat}</b></td><td class="n">${o.number(unseated.length)}</td><td>${ranges(unseated.map((s) => s.roll))}</td></tr>` : null}
  </table>
  <p class="foot">${l.printed}: ${o.printed}</p>
</section>`);
    for (const r of rooms)
      pages.push(html`<section class="page">
  ${head}
  <div class="room-name">${l.room}: ${r.name}</div>
  <p class="sub">${l.count(inRoom(r.name).length)}</p>
  <table>
    <thead><tr><th>${l.seat}</th><th>${l.roll}</th><th>${l.name}</th><th>${l.appNo}</th></tr></thead>
    ${inRoom(r.name).map((s) => html`<tr><td class="n"><b>${o.number(s.place!.seat)}</b></td><td class="n"><b>${o.number(s.roll)}</b></td><td>${childName(s)}</td><td class="code">${s.appNo}</td></tr>`)}
  </table>
</section>`);
  } else {
    const signs = d.subjects.length ? d.subjects.map((s) => s.name) : [l.signature];
    for (const r of rooms)
      pages.push(html`<section class="page">
  ${head}
  <div class="room-name">${l.room}: ${r.name}</div>
  <p class="sub">${l.count(inRoom(r.name).length)}${d.subjects.length ? ` · ${l.signature}` : ""}</p>
  <table class="att">
    <thead><tr><th>${l.seat}</th><th>${l.roll}</th><th>${l.name}</th>${signs.map((s) => html`<th>${s}</th>`)}</tr></thead>
    ${inRoom(r.name).map((s) => html`<tr><td class="n">${o.number(s.place!.seat)}</td><td class="n"><b>${o.number(s.roll)}</b></td><td>${childName(s)}<br><span style="font-size:7.5pt;color:#666">${s.appNo}</span></td>${signs.map(() => html`<td class="sign"></td>`)}</tr>`)}
  </table>
  <div class="tally">
    <div class="box">${l.present}: ______ &nbsp; ${l.absent}: ______</div>
    <div class="line">${l.invigilator}</div>
  </div>
</section>`);
  }

  return html`<!doctype html>
<html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>${pages}</body></html>`.value;
}
