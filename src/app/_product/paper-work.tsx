"use client";

// The product website's "all the paperwork, printed in one click": a tab per kind of paper (PVC ID
// card, library card, testimonial, certificates, a Class 9 marksheet, PDF and Excel reports); the
// chosen one's points and a drawing of it made in code, the cards at their real proportions
// (85.6 × 54 mm). The marksheet alone is a real picture, from the demo school (made-up students).
// The tabs stand in a column from lg up and in a row (scrolling sideways if need be) on smaller
// screens. The drawings are pictures only (hidden from screen readers; the points say it); their
// QR and barcode are patterns, not real codes.
import { useRef, useState } from "react";

type Ui = Record<string, string | string[] | string[][]>;
type Item = { key: string; tab: string; title: string; points: string[]; ui: Ui };

const G = "#0E3B2B";
const s = (ui: Ui, k: string) => ui[k] as string;

/** A QR-looking square: three finder corners and a fixed scatter of modules (not a real code). */
function FakeQr({ size = 56 }: { size?: number }) {
  const n = 21;
  const finder = (x: number, y: number) => x < 7 && y < 7;
  const on = (x: number, y: number) => {
    for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      if (finder(x - ox, y - oy) && x >= ox && y >= oy) {
        const fx = x - ox, fy = y - oy;
        return fx === 0 || fy === 0 || fx === 6 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4);
      }
    }
    return ((x * 7 + y * 13 + x * y) % 5) < 2;
  };
  const cells: React.ReactNode[] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
  return (
    <svg width={size} height={size} viewBox={`-1 -1 ${n + 2} ${n + 2}`} className="shrink-0 rounded-sm bg-white" fill="#1B2420">
      {cells}
    </svg>
  );
}

function FakeBarcode({ w = 150, h = 30 }: { w?: number; h?: number }) {
  const xs = [0, 3, 5, 9, 11, 12, 16, 19, 23, 24, 27, 31, 33, 36, 39, 40, 44, 47, 51, 52, 55, 59, 61, 64, 67, 68, 72, 75, 79, 80, 83, 87, 89, 92, 95, 96, 100, 103, 106];
  return (
    <svg width={w} height={h} viewBox={`0 0 108 ${h}`} preserveAspectRatio="none">
      {xs.map((x, i) => <rect key={x} x={x} width={i % 3 === 0 ? 2 : 1} height={h} fill="#1B2420" />)}
    </svg>
  );
}

function Avatar({ letter, tone = "#CFE3D7" }: { letter: string; tone?: string }) {
  return (
    <span className="grid size-full place-items-center text-2xl font-bold text-[#0E3B2B]" style={{ background: tone }}>
      {letter}
    </span>
  );
}

function IdCards({ ui }: { ui: Ui }) {
  const card = (kind: string, name: string, l1: string, l2: string | null, tone: string, band: string, cls: string) => (
    <div className={`absolute aspect-[54/85.6] w-44 overflow-hidden rounded-xl bg-white shadow-[0_24px_44px_-18px_rgba(14,59,43,0.55)] ring-1 ring-black/5 sm:w-48 ${cls}`}>
      <div className="px-3 pb-6 pt-3 text-center text-[11px] font-bold leading-tight text-white" style={{ background: band }}>{s(ui, "school")}</div>
      <div className="-mt-5 mx-auto size-16 overflow-hidden rounded-full ring-4 ring-white">
        <Avatar letter={name.slice(0, 1)} tone={tone} />
      </div>
      <p className="mt-1.5 text-center text-[13px] font-bold text-[#0E3B2B]">{name}</p>
      <p className="text-center text-[11px] text-[#3D4A44]">{l1}</p>
      {l2 && <p className="text-center text-[11px] text-[#3D4A44]">{l2}</p>}
      <div className="mt-2 flex justify-center"><FakeQr size={46} /></div>
      <p className="absolute inset-x-0 bottom-0 bg-[#D9951A] py-1 text-center text-[10px] font-bold text-[#0E3B2B]">{kind}</p>
    </div>
  );
  return (
    <div className="relative mx-auto h-80 w-full max-w-72 sm:h-[22rem] sm:max-w-80">
      {card(s(ui, "staffKind"), s(ui, "staffName"), s(ui, "staffLine"), null, "#FBE7C2", "#145C42", "left-0 top-6 -rotate-6")}
      {card(s(ui, "kind"), s(ui, "name"), s(ui, "line1"), s(ui, "line2"), "#CFE3D7", G, "right-0 top-0 rotate-3")}
    </div>
  );
}

function LibraryCard({ ui }: { ui: Ui }) {
  return (
    <div className="mx-auto aspect-[85.6/54] w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-[0_24px_44px_-18px_rgba(14,59,43,0.55)] ring-1 ring-black/5">
      <div className="flex items-center justify-between px-4 py-2.5 text-white" style={{ background: G }}>
        <span className="text-sm font-bold">{s(ui, "head")}</span>
        <span className="text-[11px] text-[#CFE3D7]">{s(ui, "school")}</span>
      </div>
      <div className="flex gap-3 px-4 pt-3">
        <div className="size-16 shrink-0 overflow-hidden rounded-lg"><Avatar letter={s(ui, "name").slice(0, 1)} /></div>
        <div className="min-w-0 flex-1 text-[12px] leading-snug text-[#3D4A44]">
          <p className="text-[15px] font-bold text-[#0E3B2B]">{s(ui, "name")}</p>
          <p>{s(ui, "line1")}</p>
          <p className="font-semibold text-[#1B2420]">{s(ui, "no")}</p>
          <p>{s(ui, "until")}</p>
        </div>
        <FakeQr size={52} />
      </div>
      <div className="mt-2 flex justify-center px-4"><FakeBarcode w={260} h={26} /></div>
    </div>
  );
}

function Certificate({ ui, verify }: { ui: Ui; verify?: boolean }) {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="rounded-sm bg-[#FFFDF7] p-2.5 shadow-[0_24px_44px_-18px_rgba(14,59,43,0.5)] ring-1 ring-black/5">
        <div className="border-[3px] border-double border-[#B98A2E] px-5 pb-5 pt-4">
          <p className="text-center text-[13px] font-bold text-[#0E3B2B]">{s(ui, "school")}</p>
          <p className="mt-2 text-center text-xl font-bold text-[#8F5D00]">{s(ui, "head")}</p>
          <p className="mt-1 text-right text-[11px] text-[#56616D]">{s(ui, "serial")}</p>
          <p className="mt-2 text-[13px] leading-relaxed text-[#2C3833]">{s(ui, "body")}</p>
          <div className="mt-4 flex items-end justify-between">
            <FakeQr size={44} />
            <p className="border-t border-[#3D4A44] px-2 pt-1 text-[11px] text-[#3D4A44]">{s(ui, "sign")}</p>
          </div>
        </div>
      </div>
      {verify && (
        <p style={{ "--pl-float-s": "5.5s", "--pl-float-d": "-1s" } as React.CSSProperties} className="pl-float absolute -bottom-4 -left-2 inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1F7A4D] shadow-[0_16px_36px_rgba(14,59,43,0.22)] sm:-left-6">
          <span className="grid size-6 place-items-center rounded-full bg-[#1F7A4D] text-white">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
          </span>
          {s(ui, "verify")}
        </p>
      )}
    </div>
  );
}

function Reports({ ui }: { ui: Ui }) {
  const cols = ui.cols as string[];
  const rows = ui.rows as string[][];
  return (
    <div className="relative mx-auto w-full max-w-sm pb-16">
      <div className="overflow-hidden rounded-lg bg-white shadow-[0_24px_44px_-18px_rgba(14,59,43,0.5)] ring-1 ring-black/5">
        <p className="flex items-center gap-2 bg-[#1D6F42] px-3 py-2 text-[12px] font-semibold text-white">
          <span className="rounded bg-white px-1 text-[10px] font-bold text-[#1D6F42]">X</span>{s(ui, "sheet")}
        </p>
        <table className="w-full text-[12px]">
          <thead>
            <tr className="bg-[#E8F1EC] text-left text-[#2C3833]">{cols.map((c, i) => <th key={c} className={`border border-[#D5DED9] px-2 py-1 font-semibold ${i === 2 ? "text-right" : ""}`}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]}>{r.map((c, i) => <td key={i} className={`whitespace-nowrap border border-[#E3ECE7] px-2 py-1 text-[#1B2420] ${i === 2 ? "text-right tabular-nums" : ""}`}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* the PDF beside it */}
      <div style={{ "--pl-float-s": "6.5s", "--pl-float-d": "-2s" } as React.CSSProperties} className="pl-float absolute -bottom-1 right-0 w-44 rotate-3 rounded-md bg-white p-3 shadow-[0_20px_40px_-14px_rgba(14,59,43,0.55)] ring-1 ring-black/5 sm:-right-6">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1B2420]">
          <span className="rounded bg-[#C62828] px-1 text-[9px] font-bold text-white">PDF</span>
          <span className="truncate">{s(ui, "pdf")}</span>
        </p>
        <p className="mt-2 text-[11px] font-bold text-[#0E3B2B]">{s(ui, "pdfHead")}</p>
        <div className="mt-1.5 grid grid-cols-7 gap-0.5" aria-hidden>
          {Array.from({ length: 21 }, (_, i) => (
            <span key={i} className={`h-2 rounded-[2px] ${i % 9 === 4 ? "bg-[#E8A33D]" : i % 11 === 7 ? "bg-[#D9534F]" : "bg-[#5FA77F]"}`} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The one real picture here: a Class 9 marksheet from the demo school (made-up students), with a link to it full size. */
function Marksheet({ ui }: { ui: Ui }) {
  return (
    <figure className="mx-auto w-full max-w-sm">
      <a href={s(ui, "img")} target="_blank" rel="noopener" className="group block rounded-md bg-white p-1.5 shadow-[0_24px_44px_-18px_rgba(14,59,43,0.5)] ring-1 ring-black/5">
        {/* eslint-disable-next-line @next/next/no-img-element -- a screenshot of our own marksheet */}
        <img src={s(ui, "img")} alt={s(ui, "alt")} width={698} height={989} loading="lazy" className="block h-auto w-full rounded-sm" />
        <span className="mt-1.5 flex items-center justify-center gap-1.5 py-1 text-sm font-semibold text-[#0E3B2B] group-hover:underline">
          {s(ui, "open")}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
        </span>
      </a>
      <figcaption className="mt-2 text-center text-xs text-[#56616D]">{s(ui, "note")}</figcaption>
    </figure>
  );
}

const DRAW: Record<string, (ui: Ui) => React.ReactNode> = {
  id: (ui) => <IdCards ui={ui} />,
  library: (ui) => <LibraryCard ui={ui} />,
  testimonial: (ui) => <Certificate ui={ui} />,
  attestation: (ui) => <Certificate ui={ui} verify />,
  marksheet: (ui) => <Marksheet ui={ui} />,
  reports: (ui) => <Reports ui={ui} />,
};

export function PaperWork({ items, label }: { items: Item[]; label: string }) {
  const [i, setI] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const it = items[i];

  const onKey = (e: React.KeyboardEvent, k: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (k + step + items.length) % items.length;
    setI(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <div role="tablist" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 lg:flex-col lg:overflow-visible">
        {items.map((x, k) => (
          <button
            key={x.key}
            ref={(el) => {
              tabs.current[k] = el;
            }}
            type="button"
            role="tab"
            id={`paper-tab-${x.key}`}
            aria-selected={k === i}
            aria-controls="paper-panel"
            tabIndex={k === i ? 0 : -1}
            onClick={() => setI(k)}
            onKeyDown={(e) => onKey(e, k)}
            // a glint runs over each tab in turn, a second each (globals.css .pl-tab-glint)
            style={{ "--pl-glint-d": `${k}s`, "--pl-glint-s": `${items.length}s` } as React.CSSProperties}
            className={`pl-tab-glint relative min-h-11 shrink-0 overflow-hidden whitespace-nowrap rounded-xl border px-4 text-left font-semibold transition-colors lg:py-3 ${
              k === i ? "border-[#0E3B2B] bg-[#0E3B2B] text-white" : "border-[#CFDDD5] bg-white text-[#0E3B2B] hover:bg-[#EEF5F0]"
            }`}
          >
            {x.tab}
          </button>
        ))}
      </div>
      <div id="paper-panel" role="tabpanel" aria-labelledby={`paper-tab-${it.key}`} className="rounded-3xl bg-[#F6FAF8] p-4 sm:p-8">
        <div key={it.key} className="pl-swap grid items-center gap-10 md:grid-cols-2">
          <div className="min-w-0">
            <h3 className="text-2xl font-bold text-[#0E3B2B]">{it.title}</h3>
            <ul className="mt-4 space-y-2.5 text-lg text-[#2C3833]">
              {it.points.map((p) => (
                <li key={p} className="flex gap-2.5">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1F7A4D" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mt-1 shrink-0"><path d="m5 12 5 5 9-10" /></svg>
                  {p}
                </li>
              ))}
            </ul>
          </div>
          {/* drawings are pictures only; the marksheet is a real image with its own description and link */}
          <div aria-hidden={it.key === "marksheet" ? undefined : true} className="min-w-0 py-4">{DRAW[it.key]?.(it.ui)}</div>
        </div>
      </div>
    </div>
  );
}
