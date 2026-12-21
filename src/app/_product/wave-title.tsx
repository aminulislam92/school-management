"use client";

// A product website section heading whose letters fall in one by one from above, like a wave, and
// settle in place with a little bounce, round and round from when the heading first comes into
// view (globals.css .pl-wave: every 3 seconds; standing still under the pointer or with the page
// paused). The letters start 45 ms apart, closer for a long heading, so the whole wave takes at
// most 0.9 s and every heading stands whole for a moment each round. A "letter" is what the eye sees as one: a whole Bangla grapheme, a conjunct kept
// together (a piece ending in hasanta is joined to the next, for browsers that would split it).
// Words never break in the middle. Screen readers get the heading's words once (sr-only); the
// falling letters are hidden from them. The page arrives with the heading as plain text, so
// without JavaScript, or with less motion asked for, it simply shows.
import { useEffect, useMemo, useRef, useState } from "react";

const HASANTA = "\u09CD";

export function letters(word: string): string[] {
  const parts =
    typeof Intl !== "undefined" && "Segmenter" in Intl
      ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(word)].map((g) => g.segment)
      : [word];
  const out: string[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last && (last.endsWith(HASANTA) || last.endsWith("\u200D"))) out[out.length - 1] = last + p;
    else out.push(p);
  }
  return out;
}

export function WaveTitle({ text }: { text: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<"still" | "wait" | "on">("still");
  // each letter with its place in the whole heading, and the gap between two letters' starts
  const { words, step } = useMemo(() => {
    let n = 0;
    const words = text.split(" ").map((w) => letters(w).map((ch) => ({ ch, i: n++ })));
    return { words, step: Math.min(45, 900 / Math.max(1, n)) };
  }, [text]);

  useEffect(() => {
    const el = box.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const watch = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setState("on");
          watch.disconnect();
        } else setState("wait"); // below the screen: hide the letters until it comes
      },
      { threshold: 0.6 },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return (
    <>
      <span className="sr-only">{text}</span>
      <span ref={box} aria-hidden className={`pl-wave pl-wave-${state}`}>
        {words.map((w, wi) => (
          <span key={wi}>
            {wi > 0 && " "}
            <span className="inline-block whitespace-nowrap">
              {w.map(({ ch, i }) => (
                <span key={i} className="pl-ch inline-block" style={{ animationDelay: `${Math.round(i * step)}ms` }}>
                  {ch}
                </span>
              ))}
            </span>
          </span>
        ))}
      </span>
    </>
  );
}
