"use client";

// The time rail of "a school day" (school-day.tsx): a thin grey line down the list's dots that
// fills green as the visitor scrolls through the day — full once the last stop passes the lower
// part of the screen. Placed by the box around the list: its middle lines up with the dots' column.
// For visitors who asked for less motion it is simply full.
import { useEffect, useRef } from "react";

export function DayRail() {
  const rail = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = rail.current;
    const bar = fill.current;
    if (!el || !bar) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      bar.style.transform = "scaleY(1)";
      return;
    }
    let frame = 0;
    const draw = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (window.innerHeight * 0.65 - r.top) / r.height));
      bar.style.transform = `scaleY(${p})`;
    };
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    draw();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
    };
  }, []);

  return (
    <span
      ref={rail}
      aria-hidden
      className="absolute bottom-6 left-[calc(0.75rem-1px)] top-6 w-0.5 overflow-hidden rounded-full bg-[#DDE6E1] sm:left-[calc(7rem+1.25rem-1px)]"
    >
      <span ref={fill} className="block size-full origin-top bg-[#1F7A4D]" style={{ transform: "scaleY(0)" }} />
    </span>
  );
}
