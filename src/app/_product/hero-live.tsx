"use client";

// The product website's hero picture, playing a school's day round and round: three scenes, each a
// figure counting up on the dashboard (today's attendance, today's collection, admission
// applications), then an SMS card, then a notification on the guardian's phone; it holds, the cards
// go, the next scene comes (about nine seconds each). The pause button and the rules for when it
// may move: loop-control.tsx. The page arrives showing the first scene's figure; the cards wait
// until it plays — for visitors who asked for less motion the CSS simply shows them (.pl-off) and
// the scenes stand still (the cards only float softly). The SMS card, the phone and the GPA card (wider screens) also float gently (.pl-float).
import { useEffect, useRef, useState } from "react";
import { useFormatter } from "next-intl";
import { PauseButton, useLoop } from "./loop-control";

type Card = { title: string; text: string };
export type Scene = { label: string; value: number; total?: number; money?: boolean; sms: Card; push: Card };
type Props = { scenes: Scene[]; labels: { pause: string; play: string }; dashAlt: string; phoneAlt: string; gpa: string; gpaText: string };

const COUNT_MS = 1100;
// how long each phase lasts: counting, the SMS on its own, both cards held, the cards leaving
const AFTER = [1500, 900, 3800, 900] as const;

export function HeroScene({ scenes, labels, dashAlt, phoneAlt, gpa, gpaText }: Props) {
  const format = useFormatter();
  const box = useRef<HTMLDivElement>(null);
  const { running, reduced, paused, setPaused, hold } = useLoop(box);
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState(0); // 0 counting · 1 SMS · 2 SMS and phone · 3 leaving
  const [n, setN] = useState(scenes[0].value);
  const shown = useRef(scenes[0].value);
  const started = useRef(false);
  const s = scenes[i];

  useEffect(() => {
    if (!running) return;
    let frame = 0;
    if (phase === 0) {
      const from = started.current ? shown.current : 0; // the first time from nought (the page arrived with the figure)
      started.current = true;
      const t0 = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / COUNT_MS);
        const v = Math.round(from + (s.value - from) * (1 - (1 - p) ** 3));
        shown.current = v;
        setN(v);
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    const timer = window.setTimeout(() => {
      if (phase < 3) return setPhase(phase + 1);
      shown.current = 0;
      setN(0);
      setI((i + 1) % scenes.length);
      setPhase(0);
    }, AFTER[phase]);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [running, phase, i, s.value, scenes.length]);

  const figure = s.money ? `৳${format.number(n)}` : format.number(n);
  const smsOn = phase === 1 || phase === 2;
  const pushOn = phase === 2;

  return (
    <div ref={box} {...hold} className="relative px-1 pb-8 pt-16 sm:px-5 sm:pb-10 sm:pt-4">
      <div className="relative rounded-t-2xl bg-[#1D2A25] px-2.5 pt-2.5 shadow-[0_30px_60px_-20px_rgba(14,59,43,0.45)]">
        {/* eslint-disable-next-line @next/next/no-img-element -- our own screenshot */}
        <img src="/product/dashboard.jpg" alt={dashAlt} className="block aspect-[16/10] w-full rounded-t object-cover object-left-top" />
        {/* the figure of the scene */}
        <div className="pl-count absolute bottom-3 left-3 w-36 rounded-xl bg-white/95 px-3.5 py-2.5 shadow-[0_12px_28px_rgba(14,59,43,0.25)] sm:bottom-5 sm:left-[28%] sm:w-44">
          <p className="text-xs text-[#56616D]">{s.label}</p>
          <p className="mt-0.5 text-xl font-bold leading-none text-[#0E3B2B] tabular-nums sm:text-2xl">
            {figure}
            {s.total ? <span className="text-base font-semibold text-[#56616D]"> / {format.number(s.total)}</span> : null}
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E3ECE7]" aria-hidden>
            <div className="h-full origin-left rounded-full bg-[#1F7A4D]" style={{ transform: `scaleX(${n / (s.total ?? s.value)})` }} />
          </div>
        </div>
      </div>
      <div className="-mx-6 h-3.5 rounded-b-xl bg-[#C7D3CD]" />
      {/* the guardian's phone, and the notification on it */}
      <div style={{ "--pl-float-s": "7s", "--pl-float-d": "-1.2s" } as React.CSSProperties} className="pl-float absolute bottom-0 right-0 aspect-[1/2.05] w-[5.5rem] rounded-[16px] bg-[#121A17] p-1 shadow-2xl sm:-right-1 sm:w-36 sm:rounded-[22px] sm:p-1.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- our own screenshot */}
        <img src="/product/guardian.jpg" alt={phoneAlt} className="size-full rounded-[12px] object-cover object-top sm:rounded-[17px]" />
        <div className={`pl-pop absolute -left-16 right-1 -top-3 flex items-center gap-1.5 rounded-xl bg-white px-2 py-1.5 shadow-[0_8px_20px_rgba(0,0,0,0.3)] sm:left-2.5 sm:right-2.5 sm:top-7 ${pushOn ? "" : "pl-off pl-off-up"}`}>
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#1F7A4D] text-white" aria-hidden>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
          </span>
          <span className="text-[11px] leading-tight"><b className="text-[#0E3B2B]">{s.push.title}</b><br />{s.push.text}</span>
        </div>
      </div>
      {/* the SMS */}
      <div style={{ "--pl-float-s": "5.5s", "--pl-float-d": "0s" } as React.CSSProperties} className={`pl-pop pl-float absolute left-0 top-0 z-10 flex max-w-60 items-center gap-2.5 rounded-2xl bg-white px-3.5 py-2.5 shadow-[0_16px_36px_rgba(14,59,43,0.18)] sm:-left-3 sm:top-10 sm:max-w-64 sm:px-4 sm:py-3 ${smsOn ? "" : "pl-off"}`}>
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#FBF1DC] text-[#8A5A00] sm:size-9" aria-hidden>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v11H8l-4 4z" /></svg>
        </span>
        <span className="text-[13px] leading-snug sm:text-sm"><b className="text-[#0E3B2B]">{s.sms.title}</b><br />{s.sms.text}</span>
      </div>
      <div style={{ "--pl-float-s": "6.5s", "--pl-float-d": "-3s" } as React.CSSProperties} className="pl-float absolute -bottom-1.5 left-6 hidden items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_16px_36px_rgba(14,59,43,0.18)] sm:flex">
        <span className="text-3xl font-bold leading-none text-[#0E3B2B]">{gpa}</span>
        <span className="text-sm leading-snug">GPA · A+<br /><span className="text-[#56616D]">{gpaText}</span></span>
      </div>
      {reduced !== null && <PauseButton paused={paused} onToggle={() => setPaused(!paused)} labels={labels} className="absolute right-0 top-1 z-20 sm:right-2 sm:top-2" />}
    </div>
  );
}
