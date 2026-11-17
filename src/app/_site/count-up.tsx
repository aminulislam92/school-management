"use client";

// A number on the home page (students, teachers …) that counts up from 0 once, the first time it
// is scrolled into view. The page arrives with the real number (no script, a search engine, or a
// visitor who asked for less motion keep it as it is); the count only starts while the box is
// still off screen, so nobody sees it jump back to 0.
import { useEffect, useRef, useState } from "react";

export function CountUp({ value, locale }: { value: number; locale: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  const fmt = new Intl.NumberFormat(locale);

  useEffect(() => {
    const node = el.current;
    if (!node || value <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const box = node.getBoundingClientRect();
    if (box.top < window.innerHeight && box.bottom > 0) return; // already on screen: leave it
    let frame = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const start = performance.now();
        const run = (now: number) => {
          const p = Math.min(1, (now - start) / 1200);
          setShown(Math.round(value * (1 - (1 - p) ** 3))); // eases out
          if (p < 1) frame = requestAnimationFrame(run);
        };
        frame = requestAnimationFrame(run);
      },
      { threshold: 0.6 },
    );
    setShown(0);
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value]);

  return <span ref={el}>{fmt.format(shown)}</span>;
}
