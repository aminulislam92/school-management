"use client";

// Types a word into the drawn search box of "no more digging through registers" (find-anywhere.tsx),
// once, when the box comes into view: a letter (a whole Bangla grapheme, so no broken vowel signs)
// at a time, then a blinking caret. The page arrives with the whole word, so without JavaScript or
// with less motion asked for it simply shows it.
import { useEffect, useRef, useState } from "react";

export function TypeOnce({ text }: { text: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(text);

  useEffect(() => {
    const el = box.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const letters = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((g) => g.segment);
    let timer = 0;
    const start = () => {
      let k = 0;
      const next = () => {
        k += 1;
        setShown(letters.slice(0, k).join(""));
        if (k < letters.length) timer = window.setTimeout(next, 220);
      };
      timer = window.setTimeout(next, 350);
    };
    const watch = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        watch.disconnect();
        start();
      },
      { threshold: 0.6 },
    );
    // empty until it is seen (it is well below the first screen, so this is not seen either)
    const hide = window.setTimeout(() => setShown(""), 0);
    watch.observe(el);
    return () => {
      watch.disconnect();
      window.clearTimeout(timer);
      window.clearTimeout(hide);
    };
  }, [text]);

  return (
    <span ref={box} className="inline-flex items-center">
      {shown}
      <span className="ml-0.5 inline-block h-5 w-0.5 bg-[#0E3B2B] motion-safe:animate-pulse" aria-hidden />
    </span>
  );
}
