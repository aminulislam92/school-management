"use client";

// "Easier work for everyone": a tab per role (head teacher, accountant, teacher, guardian,
// committee); the chosen one's points and a picture of what they see. The dark pill slides to the
// chosen tab (across rows too, when the tabs wrap on a phone) and the panel fades in anew. Until
// the page wakes up, or when the pill can't be measured, the chosen tab is simply filled.
import { useLayoutEffect, useRef, useState } from "react";

type Role = { name: string; points: string[]; img: string; alt: string; pos: string };
type Pill = { left: number; top: number; width: number; height: number };

export function RoleTabs({ roles, label }: { roles: Role[]; label: string }) {
  const [i, setI] = useState(0);
  const [pill, setPill] = useState<Pill | null>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const r = roles[i];

  useLayoutEffect(() => {
    const measure = () => {
      const b = tabs.current[i];
      setPill(b ? { left: b.offsetLeft, top: b.offsetTop, width: b.offsetWidth, height: b.offsetHeight } : null);
    };
    measure();
    // again when the tabs change size: the window, or the Bangla font arriving after the page
    const watch = new ResizeObserver(measure);
    if (list.current) watch.observe(list.current);
    return () => watch.disconnect();
  }, [i]);

  // arrow keys move between the tabs, as screen reader users expect
  const onKey = (e: React.KeyboardEvent, k: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = (k + step + roles.length) % roles.length;
    setI(next);
    tabs.current[next]?.focus();
  };

  return (
    <>
      <div ref={list} role="tablist" aria-label={label} className="relative mt-6 flex flex-wrap gap-2">
        {pill && <span aria-hidden className="pl-tabs-pill absolute rounded-full bg-[#0E3B2B]" style={pill} />}
        {roles.map((x, k) => (
          <button
            key={x.name}
            ref={(el) => {
              tabs.current[k] = el;
            }}
            type="button"
            role="tab"
            id={`role-tab-${k}`}
            aria-selected={k === i}
            aria-controls="role-panel"
            tabIndex={k === i ? 0 : -1}
            onClick={() => setI(k)}
            onKeyDown={(e) => onKey(e, k)}
            className={`relative min-h-11 rounded-full border px-5 font-semibold transition-colors duration-300 ${
              k === i
                ? `border-[#0E3B2B] text-white ${pill ? "bg-transparent" : "bg-[#0E3B2B]"}`
                : "border-[#CFDDD5] bg-white text-[#0E3B2B] hover:bg-[#EEF5F0]"
            }`}
          >
            {x.name}
          </button>
        ))}
      </div>
      <div id="role-panel" role="tabpanel" aria-labelledby={`role-tab-${i}`} className="mt-6 rounded-3xl bg-[#F6FAF8] p-6 sm:p-8">
        <div key={i} className="pl-swap grid items-center gap-8 md:grid-cols-2">
          <div>
            <p className="text-2xl font-bold text-[#0E3B2B]">{r.name}</p>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-lg text-[#2C3833]">
              {r.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- our own screenshots, already sized */}
          <img src={r.img} alt={r.alt} loading="lazy" className="max-h-80 w-full rounded-xl border border-[#DDE6E1] bg-white object-cover" style={{ objectPosition: r.pos }} />
        </div>
      </div>
    </>
  );
}
