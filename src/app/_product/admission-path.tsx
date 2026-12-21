"use client";

// The product website's "admission: from application to the classroom": the six steps of online
// admission (they do happen in this order, hence the numbers), with a tab for two examples — Class
// 6 by lottery and Class 9 by an admission test. Changing the tab changes only the selection step
// and the drawing beside the steps: the lottery's result with its code (anyone can re-check the
// order with it), or the test's merit list with an admit card. Under them the selection rules
// (quotas, twins, ties, Class 11 by GPA). The drawings are pictures only (hidden from screen
// readers; the steps say it).
import { useRef, useState } from "react";

type Step = { title: string; text?: string; six?: { title: string; text: string }; nine?: { title: string; text: string } };
type SixUi = { head: string; code: string; seed: string; check: string; cols: string[]; rows: string[][] };
type NineUi = { head: string; cols: string[]; rows: string[][]; admit: string; roll: string; room: string };
type Props = {
  label: string;
  tabs: { six: string; nine: string };
  steps: Step[];
  rules: { title: string; items: string[] };
  ui: { six: SixUi; nine: NineUi };
  digits: string[];
};
type Key = "six" | "nine";

const CARD = "rounded-2xl border border-[#DDE6E1] bg-white shadow-[0_24px_50px_-28px_rgba(14,59,43,0.45)]";

/** A list's result: green for selected, gold for the waiting list (the drawings' last row). */
function Chip({ text, waiting }: { text: string; waiting: boolean }) {
  return (
    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${waiting ? "bg-[#FBF1DC] text-[#7A4E00]" : "bg-[#E6F3EC] text-[#1F7A4D]"}`}>{text}</span>
  );
}

function List({ cols, rows }: { cols: string[]; rows: string[][] }) {
  return (
    <table className="w-full text-left text-sm">
      <thead>
        <tr className="text-xs text-[#56616D]">
          {cols.map((c, i) => <th key={c} className={`px-2 py-2 font-medium first:pl-4 last:pr-4 ${i === cols.length - 1 ? "text-right" : ""}`}>{c}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, n) => (
          <tr key={r[1]} className="border-t border-[#EEF2F0]">
            {r.map((c, i) => (
              <td key={i} className={`px-2 py-2 first:pl-4 last:pr-4 ${i === r.length - 1 ? "text-right" : "tabular-nums text-[#1B2420]"}`}>
                {i === r.length - 1 ? <Chip text={c} waiting={n === rows.length - 1} /> : c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Lottery({ ui }: { ui: SixUi }) {
  return (
    <div className={`${CARD} overflow-hidden`}>
      <p className="border-b border-[#E3ECE7] bg-[#F6FAF8] px-4 py-3 font-bold text-[#0E3B2B]">{ui.head}</p>
      <div className="mx-4 mt-3 rounded-xl border border-dashed border-[#B98A2E] bg-[#FBF6EA] px-3 py-2.5">
        <p className="text-xs text-[#5C4A1E]">{ui.code}</p>
        <p className="font-mono text-base font-semibold tracking-wider text-[#0E3B2B]">{ui.seed}</p>
        <p className="mt-0.5 text-xs text-[#5C4A1E]">{ui.check}</p>
      </div>
      <div className="mt-2 pb-2"><List cols={ui.cols} rows={ui.rows} /></div>
    </div>
  );
}

function Merit({ ui }: { ui: NineUi }) {
  return (
    <div className="relative pb-20">
      <div className={`${CARD} overflow-hidden`}>
        <p className="border-b border-[#E3ECE7] bg-[#F6FAF8] px-4 py-3 font-bold text-[#0E3B2B]">{ui.head}</p>
        <div className="pb-2"><List cols={ui.cols} rows={ui.rows} /></div>
      </div>
      {/* the admit card that went before */}
      <div style={{ "--pl-float-s": "6s", "--pl-float-d": "-1.5s" } as React.CSSProperties} className={`${CARD} pl-float absolute bottom-0 right-2 w-56 -rotate-2 px-4 py-3 sm:-right-3`}>
        <p className="text-sm font-bold text-[#8F5D00]">{ui.admit}</p>
        <p className="mt-0.5 text-sm font-semibold text-[#0E3B2B]">{ui.roll}</p>
        <p className="text-xs text-[#56616D]">{ui.room}</p>
      </div>
    </div>
  );
}

export function AdmissionPath({ label, tabs, steps, rules, ui, digits }: Props) {
  const [key, setKey] = useState<Key>("six");
  const keys: Key[] = ["six", "nine"];
  const btn = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, k: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const next = (k + 1) % 2;
    setKey(keys[next]);
    btn.current[next]?.focus();
  };

  return (
    <>
      <div role="tablist" aria-label={label} className="mt-7 flex flex-wrap gap-2">
        {keys.map((k, i) => (
          <button
            key={k}
            ref={(el) => {
              btn.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`admit-tab-${k}`}
            aria-selected={key === k}
            aria-controls="admit-panel"
            tabIndex={key === k ? 0 : -1}
            onClick={() => setKey(k)}
            onKeyDown={(e) => onKey(e, i)}
            className={`min-h-11 rounded-full border px-5 font-semibold transition-colors ${key === k ? "border-[#0E3B2B] bg-[#0E3B2B] text-white" : "border-[#CFDDD5] bg-white text-[#0E3B2B] hover:bg-[#EEF5F0]"}`}
          >
            {tabs[k]}
          </button>
        ))}
      </div>
      <div id="admit-panel" role="tabpanel" aria-labelledby={`admit-tab-${key}`} className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-14">
        <ol className="space-y-4">
          {steps.map((st, i) => {
            const v = st[key];
            const changes = !!v;
            return (
              <li key={st.title} className="flex gap-4">
                <span className={`grid size-9 shrink-0 place-items-center rounded-full font-bold ${changes ? "bg-[#D9951A] text-[#0E3B2B]" : "bg-[#0E3B2B] text-white"}`} aria-hidden>{digits[i]}</span>
                <div key={changes ? key : undefined} className={`min-w-0 pt-1 ${changes ? "pl-swap" : ""}`}>
                  <p className="text-lg font-bold text-[#0E3B2B]">{v ? `${st.title}: ${v.title}` : st.title}</p>
                  <p className="mt-0.5 leading-relaxed text-[#3D4A44]">{v ? v.text : st.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
        <div aria-hidden className="min-w-0 lg:pt-2">
          <div key={key} className="pl-swap mx-auto max-w-sm">
            {key === "six" ? <Lottery ui={ui.six} /> : <Merit ui={ui.nine} />}
          </div>
        </div>
      </div>
      <div className="mt-10 rounded-2xl border border-[#E8D9B5] bg-[#FBF6EA] px-5 py-4">
        <p className="font-bold text-[#5C4A1E]">{rules.title}</p>
        <ul className="mt-2 grid gap-x-8 gap-y-1.5 text-[#4A3B14] sm:grid-cols-2">
          {rules.items.map((r) => (
            <li key={r} className="flex gap-2">
              <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-[#B98A2E]" aria-hidden />
              {r}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
