"use client";

// The drawn search box of "no more digging through registers" (find-anywhere.tsx), searching round
// and round as the panel's search (Ctrl+K) really does: by a name (students, teachers, guardians),
// by a full mobile number (the guardian and their children), by part of a receipt number. Each
// is typed a letter at a time (a whole Bangla grapheme, so no broken vowel signs), its results come,
// it holds, it is erased, the next one. The pause button and the rules for when it may move:
// loop-control.tsx. The page arrives with the first search and its results; with less motion asked
// for it stays so. The box is a picture (hidden from screen readers); the words beside it say it.
import { useEffect, useMemo, useRef, useState } from "react";
import { PauseButton, useLoop } from "./loop-control";

type Result = { kind: string; name: string; meta: string };
export type Search = { query: string; results: Result[] };
type Mode = "typing" | "hold" | "erasing" | "gap";

const TYPE_MS = 170;
const ERASE_MS = 45;
const HOLD_MS = 3000;
const GAP_MS = 500;

const graphemes = (text: string) => [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((g) => g.segment);

export function SearchLoop({ searches, labels }: { searches: Search[]; labels: { pause: string; play: string } }) {
  const box = useRef<HTMLDivElement>(null);
  const { running, reduced, paused, setPaused, hold } = useLoop(box);
  const letters = useMemo(() => searches.map((s) => graphemes(s.query)), [searches]);
  const [si, setSi] = useState(0);
  const [k, setK] = useState(letters[0].length);
  const [mode, setMode] = useState<Mode>("hold");
  const started = useRef(false);
  const word = letters[si];

  useEffect(() => {
    if (!running) return;
    const later = (ms: number, f: () => void) => window.setTimeout(f, ms);
    let timer = 0;
    if (!started.current)
      // the first time it plays, type the first search from the start
      timer = later(0, () => {
        started.current = true;
        setK(0);
        setMode("typing");
      });
    else if (mode === "typing") timer = k < word.length ? later(TYPE_MS, () => setK(k + 1)) : later(250, () => setMode("hold"));
    else if (mode === "hold") timer = later(HOLD_MS, () => setMode("erasing"));
    else if (mode === "erasing") timer = k > 0 ? later(ERASE_MS, () => setK(k - 1)) : later(0, () => setMode("gap"));
    else
      timer = later(GAP_MS, () => {
        setSi((si + 1) % searches.length);
        setMode("typing");
      });
    return () => window.clearTimeout(timer);
  }, [running, mode, k, si, word.length, searches.length]);

  const s = searches[si];
  const show = mode === "hold";

  return (
    <div ref={box} {...hold} className="relative mx-auto max-w-md">
      <div aria-hidden style={{ "--pl-float-s": "7.5s", "--pl-float-d": "-2s" } as React.CSSProperties} className="pl-float rounded-2xl bg-white p-3 text-[#1B2420] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.5)]">
        <div className="flex items-center gap-2.5 rounded-xl border-2 border-[#0E3B2B] px-3.5 py-3">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#56616D" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <span className="inline-flex min-w-0 flex-1 items-center text-lg font-semibold">
            <span className="truncate">{word.slice(0, k).join("")}</span>
            <span className="ml-0.5 inline-block h-5 w-0.5 shrink-0 bg-[#0E3B2B] motion-safe:animate-pulse" />
          </span>
          <kbd className="rounded-md border border-[#DDE6E1] bg-[#F6FAF8] px-2 py-0.5 font-sans text-xs text-[#56616D]">Ctrl K</kbd>
        </div>
        {/* room for three results, so the box doesn't jump */}
        <ul className={`pl-pop mt-2 min-h-[12.75rem] ${show ? "" : "pl-off"}`}>
          {s.results.map((r) => (
            <li key={r.name + r.meta} className="flex items-center gap-3 rounded-xl px-3 py-2.5 first:bg-[#EEF5F0]">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#CFE3D7] font-bold text-[#0E3B2B]">{r.name.slice(0, 1)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-[#0E3B2B]">{r.name}</span>
                <span className="block truncate text-sm text-[#56616D]">{r.meta}</span>
              </span>
              <span className="shrink-0 rounded-full bg-[#FBF1DC] px-2.5 py-0.5 text-xs font-semibold text-[#7A4E00]">{r.kind}</span>
            </li>
          ))}
        </ul>
      </div>
      {reduced !== null && <PauseButton paused={paused} onToggle={() => setPaused(!paused)} labels={labels} className="absolute -right-3 -top-3" />}
    </div>
  );
}
