"use client";

// The product website's hero moment: today's attendance counting up on the dashboard picture (the
// chip fades in, globals.css .pl-count), then the guardian's SMS and the fee paid follow (CSS only).
// The page arrives with the final figure, so without JavaScript or with less motion asked for it
// simply shows "412 / 430". It counts only while the chip is still fading in: if the page woke up
// late (a slow phone), the visitor has already seen the figure, and it doesn't restart.
import { useEffect, useRef, useState } from "react";
import { useFormatter } from "next-intl";

export function AttendanceCount({ label, present, total }: { label: string; present: number; total: number }) {
  const format = useFormatter();
  const box = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(present);

  useEffect(() => {
    const el = box.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (Number(getComputedStyle(el).opacity) > 0.5) return;
    let frame = 0;
    const start = performance.now();
    const ms = 1100;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setN(Math.round(present * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [present]);

  return (
    <div ref={box} className="pl-count absolute bottom-3 left-3 w-36 rounded-xl bg-white/95 px-3.5 py-2.5 shadow-[0_12px_28px_rgba(14,59,43,0.25)] sm:bottom-5 sm:left-[28%] sm:w-44">
      <p className="text-xs text-[#56616D]">{label}</p>
      <p className="mt-0.5 text-xl font-bold leading-none text-[#0E3B2B] tabular-nums sm:text-2xl">
        {format.number(n)} <span className="text-base font-semibold text-[#56616D]">/ {format.number(total)}</span>
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E3ECE7]" aria-hidden>
        <div className="h-full origin-left rounded-full bg-[#1F7A4D]" style={{ transform: `scaleX(${n / total})` }} />
      </div>
    </div>
  );
}
