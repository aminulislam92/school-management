// The seat plan (US-7.6) as PDF, A4 portrait:
//   page 1     every room with the classes / sections and roll numbers in it (for the office)
//   then       one page per room, for its door: seat, class, section, roll, name, ID
import "server-only";
import type { SeatPlanData } from "@/server/exams/admit-cards";
import { rollRanges } from "@/server/services/seat-plan";
import { html, trusted, type SafeHtml } from "../html";

export type SeatPlanLabels = {
  title: string; summary: string; room: string; seats: string; who: string; seat: string; class: string; section: string; roll: string;
  student: string; studentId: string; mixed: string; short: string; printed: string;
  count: (n: number) => string; // "৪০ জন"
};

type Options = { data: SeatPlanData; labels: SeatPlanLabels; bn: boolean; fontCss: string; number: (n: number) => string; printed: string };

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 portrait; margin: 11mm 12mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 9.5pt; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { page-break-after: always; }
.page:last-child { page-break-after: auto; }
.school { text-align: center; font-size: 14pt; font-weight: 700; color: #1e3a8a; }
.title { text-align: center; font-size: 11pt; font-weight: 600; margin-top: 0.5mm; }
.room-name { text-align: center; font-size: 26pt; font-weight: 700; margin: 2mm 0 1mm; }
.sub { text-align: center; color: #444; font-size: 9pt; }
.short { margin-top: 2mm; text-align: center; color: #b91c1c; font-weight: 600; }
table { width: 100%; border-collapse: collapse; margin-top: 3mm; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
th { background: #e8edf8; color: #1e3a8a; font-weight: 600; text-align: left; padding: 1mm 2mm; border: 0.2mm solid #c7d2ea; }
td { padding: 0.8mm 2mm; border: 0.2mm solid #ddd; vertical-align: top; }
td.n { text-align: center; font-variant-numeric: tabular-nums; width: 14mm; }
td.code { font-family: monospace; }
.foot { margin-top: 3mm; text-align: right; font-size: 7.5pt; color: #777; }
`;

export function seatPlanHtml(o: Options): string {
  const { data: d, labels: l, bn } = o;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const className = (id: number) => name(d.classes.find((c) => c.id === id) ?? { nameBn: "", nameEn: "" });
  const head = html`<div class="school">${name(d.school)}</div><div class="title">${l.title} · ${d.exam.name} · ${d.exam.session}</div>`;
  const inRoom = (room: string) => d.seats.filter((s) => s.room === room);
  const ranges = (rolls: number[]) => rollRanges(rolls).map(([a, b]) => (a === b ? o.number(a) : `${o.number(a)}–${o.number(b)}`)).join(", ");

  const summary = html`<section class="page">
  ${head}
  <p class="sub">${l.summary} · ${l.count(d.students)}${d.mix ? ` · ${l.mixed}` : ""}</p>
  ${d.short ? html`<p class="short">${l.short}</p>` : null}
  <table>
    <thead><tr><th>${l.room}</th><th>${l.seats}</th><th>${l.who}</th></tr></thead>
    ${d.rooms.map((r) => {
      const seats = inRoom(r.name);
      const groups = new Map<string, { classId: number; section: string; rolls: number[] }>();
      for (const s of seats) {
        const k = `${s.student.classKey}/${s.student.section}`;
        const g = groups.get(k) ?? { classId: s.student.classKey, section: s.student.section, rolls: [] };
        g.rolls.push(s.student.roll);
        groups.set(k, g);
      }
      return html`<tr><td><b>${r.name}</b></td><td class="n">${o.number(seats.length)} / ${o.number(r.seats)}</td><td>${[...groups.values()].map((g, i) => html`${i ? html`<br>` : null}${className(g.classId)} (${g.section}): ${l.roll} ${ranges(g.rolls)}`)}</td></tr>`;
    })}
  </table>
  <p class="foot">${l.printed}: ${o.printed}</p>
</section>`;

  const doors: SafeHtml[] = d.rooms
    .filter((r) => inRoom(r.name).length > 0)
    .map(
      (r) => html`<section class="page">
  ${head}
  <div class="room-name">${l.room}: ${r.name}</div>
  <p class="sub">${l.count(inRoom(r.name).length)}</p>
  <table>
    <thead><tr><th>${l.seat}</th><th>${l.class}</th><th>${l.section}</th><th>${l.roll}</th><th>${l.student}</th><th>${l.studentId}</th></tr></thead>
    ${inRoom(r.name).map((s) => html`<tr><td class="n"><b>${o.number(s.seat)}</b></td><td>${className(s.student.classKey)}</td><td>${s.student.section}</td><td class="n">${o.number(s.student.roll)}</td><td>${name(s.student)}</td><td class="code">${s.student.studentCode}</td></tr>`)}
  </table>
</section>`,
    );

  return html`<!doctype html>
<html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>${summary}${doors}</body></html>`.value;
}
