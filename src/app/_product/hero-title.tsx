"use client";

// The product website's big heading: "From admission to <results>, the whole school in one place".
// As the page opens its letters fall in once like a wave, in CSS alone, so it plays at the first
// paint without waiting for JavaScript (globals.css .pl-wave-once). Then the one word after "to"
// rolls up to the next of the software's big jobs every 2.5 seconds — results, fees, attendance,
// certificates, routines — while the rest stands still and readable. Its box takes the width of the
// word showing, sliding to the next one, so the comma after it never leaves a gap. It pauses with
// the page's pause button, under the pointer and off screen (loop-control.tsx); with less motion asked
// for it stays on the first word. Screen readers and search engines read the plain sentence.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLoop } from "./loop-control";
import { letters } from "./wave-title";

type Parts = { before: string; words: string[]; after: string };

const STEP_MS = 45;
const ROLL_MS = 2500;

export function HeroTitle({ title, parts, className }: { title: string; parts: Parts; className: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const word = useRef<(HTMLSpanElement | null)[]>([]);
  const { running, hold } = useLoop(box);
  const [i, setI] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  const [width, setWidth] = useState<number | null>(null);

  // the first word (and so the first roll) only once the wave has landed
  const before = parts.before.split(" ").map(letters);
  const after = parts.after.split(" ").map(letters);
  const nBefore = before.flat().length;
  const landed = (nBefore + 1 + after.flat().length) * STEP_MS + 650;

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => {
      setPrev(i);
      setI((i + 1) % parts.words.length);
    }, prev === null ? Math.max(ROLL_MS, landed) : ROLL_MS);
    return () => window.clearTimeout(timer);
  }, [running, i, prev, landed, parts.words.length]);

  // the box follows the showing word width (measured; again when the font arrives or the size changes)
  useLayoutEffect(() => {
    const measure = () => {
      const w = word.current[i];
      if (w) setWidth(w.offsetWidth);
    };
    measure();
    const watch = new ResizeObserver(measure);
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, [i]);

  let n = 0;
  const wave = (groups: string[][], key: string) =>
    groups.map((w, wi) => (
      <span key={`${key}${wi}`}>
        {wi > 0 && " "}
        <span className="inline-block whitespace-nowrap">
          {w.map((ch) => {
            const k = n++;
            return (
              <span key={k} className="pl-ch inline-block" style={{ animationDelay: `${k * STEP_MS}ms` }}>
                {ch}
              </span>
            );
          })}
        </span>
      </span>
    ));

  const head = wave(before, "b");
  const rollAt = n++;
  const tail = wave(after, "a");

  return (
    <h1 className={className}>
      <span className="sr-only">{title}</span>
      <span ref={box} aria-hidden className="pl-wave-once" {...hold}>
        {head}{" "}
        {/* the rolling word: every word stacked in one place, the showing one in view */}
        <span
          className="pl-ch relative inline-grid overflow-hidden whitespace-nowrap align-bottom transition-[width] duration-300 ease-out -mb-[0.06em] -mt-[0.16em] pb-[0.06em] pt-[0.16em]"
          style={{ animationDelay: `${rollAt * STEP_MS}ms`, width: width ?? undefined }}
        >
          {parts.words.map((w, k) => (
            <span
              key={w}
              ref={(el) => {
                word.current[k] = el;
              }}
              className={`col-start-1 row-start-1 justify-self-start ${
                k === i
                  ? "translate-y-0 opacity-100 transition-[translate,opacity] duration-500 ease-out"
                  : k === prev
                    ? "-translate-y-[120%] opacity-0 transition-[translate,opacity] duration-500 ease-out"
                    : "translate-y-[120%] opacity-0"
              }`}
            >
              {w}
            </span>
          ))}
        </span>
        {tail}
      </span>
    </h1>
  );
}
