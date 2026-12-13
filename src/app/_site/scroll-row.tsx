"use client";

// A row of cards that slides sideways: the browser's own scrolling (a finger, a trackpad, the
// keyboard) snapping to the cards, plus ‹ › buttons that move it by a screenful. The buttons hide
// at the ends and when everything fits.
// `auto` (the facilities on the home page, when the school leaves it on): it also moves by itself,
// one card every `auto.seconds`, back to the start after the last — only while it doesn't all fit,
// is on the screen, the tab is visible and no pointer, finger or keyboard is on it; never for
// visitors who asked their device for less motion. Once the visitor moves it themselves (a swipe,
// the wheel, a key, ‹ ›, a dot) it stops for good: then it is theirs. Dots under it show the first
// card in view and move to a card.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Auto = { seconds: number; dot: string; dots: string };

const REDUCE = "(prefers-reduced-motion: reduce)";
const onMotion = (cb: () => void) => {
  const m = window.matchMedia(REDUCE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const onVisibility = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};

export function ScrollRow({ children, label, prev, next, auto }: { children: React.ReactNode; label: string; prev: string; next: string; auto?: Auto }) {
  const list = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const [first, setFirst] = useState(0); // the first card in view
  const [count, setCount] = useState(0);
  const [stopped, setStopped] = useState(false); // the visitor moved it: no more moving by itself
  const [held, setHeld] = useState(false);
  const [inView, setInView] = useState(false);
  const reduce = useSyncExternalStore(onMotion, () => window.matchMedia(REDUCE).matches, () => true);
  const hidden = useSyncExternalStore(onVisibility, () => document.visibilityState !== "visible", () => true);

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const check = () => {
      setEnds({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
      const items = [...el.children] as HTMLElement[];
      setCount(items.length);
      const base = items[0]?.offsetLeft ?? 0;
      const i = items.findIndex((li) => li.offsetLeft - base >= el.scrollLeft - 8);
      setFirst(i < 0 ? items.length - 1 : i);
    };
    check();
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    const seen = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.4 });
    seen.observe(el);
    return () => {
      el.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      seen.disconnect();
    };
  }, []);

  const toCard = useCallback((i: number) => {
    const el = list.current;
    const items = el ? ([...el.children] as HTMLElement[]) : [];
    if (!el || !items[i]) return;
    el.scrollTo({ left: items[i].offsetLeft - items[0].offsetLeft, behavior: "smooth" });
  }, []);

  const fits = ends.start && ends.end;
  const moving = !!auto && !stopped && !held && inView && !hidden && !reduce && !fits;
  useEffect(() => {
    if (!moving || !auto) return;
    const timer = window.setInterval(() => {
      if (ends.end) toCard(0); // after the last: back to the start
      else toCard(first + 1);
    }, auto.seconds * 1000);
    return () => window.clearInterval(timer);
  }, [moving, auto, ends.end, first, toCard]);

  const stop = () => setStopped(true);
  const move = (dir: number) => {
    stop();
    list.current?.scrollBy({ left: dir * list.current.clientWidth * 0.9, behavior: "smooth" });
  };
  const button = "absolute top-1/2 z-10 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-[#D5DBE1] bg-white text-[#17212B] shadow-md hover:bg-[var(--site-tint)] focus-visible:outline-2 focus-visible:outline-[var(--site-main)] sm:grid";

  return (
    <div className="relative" onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)} onPointerLeave={(e) => e.pointerType === "mouse" && setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <ul ref={list} aria-label={label} tabIndex={0}
        onTouchStart={auto ? stop : undefined} onWheel={auto ? stop : undefined} onKeyDown={auto ? stop : undefined} onPointerDown={auto ? (e) => e.pointerType !== "mouse" && stop() : undefined}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-4 pt-2 [scrollbar-width:thin] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--site-main)]">
        {children}
      </ul>
      {!ends.start && (
        <button type="button" onClick={() => move(-1)} aria-label={prev} className={`${button} -left-5`}><ChevronLeft className="size-5" aria-hidden /></button>
      )}
      {!ends.end && (
        <button type="button" onClick={() => move(1)} aria-label={next} className={`${button} -right-5`}><ChevronRight className="size-5" aria-hidden /></button>
      )}
      {auto && !fits && count > 1 && (
        <div className="mt-1 flex flex-wrap justify-center gap-1.5" role="group" aria-label={auto.dots}>
          {Array.from({ length: count }, (_, i) => (
            <button key={i} type="button" onClick={() => { stop(); toCard(i); }} aria-label={auto.dot.replace("{n}", String(i + 1))} aria-current={i === first || undefined}
              className={`h-2 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)] ${i === first ? "w-6 bg-[var(--site-main)]" : "w-2 bg-[#C9D1D9] hover:bg-[#9AA5B1]"}`} />
          ))}
        </div>
      )}
    </div>
  );
}
