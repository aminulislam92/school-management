"use client";

// A row of cards that slides sideways: the browser's own scrolling (a finger, a trackpad, the
// keyboard) snapping to the cards, plus ‹ › buttons that move it by a screenful. The buttons hide
// at the ends and when everything fits.
// `auto` (the facilities on the home page, when the school leaves it on): it also moves by itself,
// one card every `auto.seconds`, and it never ends: after the last card the first comes again from
// the right. For that the caller passes `copy` — the same cards once more (hidden from screen
// readers and the keyboard, no ids) — and when the row has scrolled into the copy it jumps back by
// the cards' width at once, to the same picture: nobody sees it. ‹ › go round too. It moves only
// while the cards don't all fit, the row is on the screen, the tab is visible and no pointer,
// finger or keyboard is on it; never for visitors who asked their device for less motion. Once the
// visitor moves it themselves (a sideways swipe or wheel, a key, ‹ ›, a dot) it stops moving by itself
// for good — it still goes round under their hand. It also holds still while a window opened from
// one of its cards is up (RowPause, facility-window.tsx). Dots under it show the first card in view and
// move to a card.
import { Children, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { RowPause } from "./row-pause";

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

export function ScrollRow({ children, copy, label, prev, next, auto }: { children: React.ReactNode; copy?: React.ReactNode; label: string; prev: string; next: string; auto?: Auto }) {
  const list = useRef<HTMLUListElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null); // where a finger came down on the row
  const n = Children.count(children); // the real cards (the copy comes after them)
  const [ends, setEnds] = useState({ start: true, end: true });
  const [fits, setFits] = useState(true); // all the real cards fit: nothing to slide, no copy shown
  const [first, setFirst] = useState(0); // the first card in view, counted in the real cards
  const [stopped, setStopped] = useState(false); // the visitor moved it: no more moving by itself
  const [held, setHeld] = useState(false);
  const [inView, setInView] = useState(false);
  const reduce = useSyncExternalStore(onMotion, () => window.matchMedia(REDUCE).matches, () => true);
  const hidden = useSyncExternalStore(onVisibility, () => document.visibilityState !== "visible", () => true);
  const loop = !!copy && !fits;
  const paused = useContext(RowPause); // a window opened from a card is on the screen

  /** The width of the real cards, gap included: how far the copy is from them. 0 before it is drawn. */
  const loopWidth = useCallback(() => {
    const el = list.current;
    const items = el ? ([...el.children] as HTMLElement[]) : [];
    return items.length > n ? items[n].offsetLeft - items[0].offsetLeft : 0;
  }, [n]);

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    let idle: number | undefined;
    const check = () => {
      const items = [...el.children] as HTMLElement[];
      const base = items[0]?.offsetLeft ?? 0;
      const last = items[n - 1];
      setFits(!last || last.offsetLeft - base + last.offsetWidth <= el.clientWidth + 4);
      setEnds({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
      const i = items.findIndex((li) => li.offsetLeft - base >= el.scrollLeft - 8);
      setFirst(n ? (i < 0 ? n - 1 : i % n) : 0);
      // in the copy and the scrolling has come to rest: back to the same picture in the real cards
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        const w = loopWidth();
        if (w && el.scrollLeft >= w - 2) el.scrollTo({ left: el.scrollLeft - w, behavior: "instant" });
      }, 140);
    };
    check();
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    const seen = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.4 });
    seen.observe(el);
    return () => {
      window.clearTimeout(idle);
      el.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      seen.disconnect();
    };
  }, [n, loopWidth]);

  /** Scroll so card `i` is first (i may be in the copy: n…2n−1). */
  const toCard = useCallback((i: number) => {
    const el = list.current;
    const items = el ? ([...el.children] as HTMLElement[]) : [];
    if (!el || !items[i]) return;
    el.scrollTo({ left: items[i].offsetLeft - items[0].offsetLeft, behavior: "smooth" });
  }, []);

  const moving = !!auto && !stopped && !held && !paused && inView && !hidden && !reduce && !fits;
  useEffect(() => {
    if (!moving) return;
    const timer = window.setInterval(() => {
      if (loop) toCard(first + 1); // the next card; after the last, the copy's first (then the jump back)
      else if (ends.end) toCard(0);
      else toCard(first + 1);
    }, (auto?.seconds ?? 4) * 1000);
    return () => window.clearInterval(timer);
  }, [moving, loop, auto?.seconds, ends.end, first, toCard]);

  const stop = () => setStopped(true);
  const move = (dir: number) => {
    stop();
    const el = list.current;
    if (!el) return;
    // going back from the very start round the loop: first stand at the same picture in the copy
    if (loop && dir < 0 && el.scrollLeft < 4) el.scrollTo({ left: loopWidth(), behavior: "instant" });
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" });
  };
  const button = "absolute top-1/2 z-10 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-[#D5DBE1] bg-white text-[#17212B] shadow-md hover:bg-[var(--site-tint)] focus-visible:outline-2 focus-visible:outline-[var(--site-main)] sm:grid";

  return (
    <div className="relative" onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)} onPointerLeave={(e) => e.pointerType === "mouse" && setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <ul ref={list} aria-label={label} tabIndex={0}
        // only a sideways move is the visitor's own: scrolling the page up and down over the row (the
        // wheel, or a finger going up the screen) leaves it moving by itself
        onWheel={auto ? (e) => (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) && stop() : undefined}
        onTouchStart={auto ? (e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; } : undefined}
        onTouchMove={auto ? (e) => {
          const s = touch.current;
          if (!s) return;
          const dx = Math.abs(e.touches[0].clientX - s.x), dy = Math.abs(e.touches[0].clientY - s.y);
          if (dx > 10 && dx > dy) { touch.current = null; stop(); }
        } : undefined}
        onKeyDown={auto ? stop : undefined}
        // with dots (auto) the browser's own scrollbar is left out: the dots and ‹ › say where it is
        className={`flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pt-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--site-main)] ${auto ? "pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "pb-4 [scrollbar-width:thin]"}`}>
        {children}
        {loop && copy}
      </ul>
      {(loop || !ends.start) && !fits && (
        <button type="button" onClick={() => move(-1)} aria-label={prev} className={`${button} -left-5`}><ChevronLeft className="size-5" aria-hidden /></button>
      )}
      {(loop || !ends.end) && !fits && (
        <button type="button" onClick={() => move(1)} aria-label={next} className={`${button} -right-5`}><ChevronRight className="size-5" aria-hidden /></button>
      )}
      {auto && !fits && n > 1 && (
        <div className="mt-1 flex flex-wrap justify-center gap-1.5" role="group" aria-label={auto.dots}>
          {Array.from({ length: n }, (_, i) => (
            <button key={i} type="button" onClick={() => { stop(); toCard(i); }} aria-label={auto.dot.replace("{n}", String(i + 1))} aria-current={i === first || undefined}
              className={`h-2 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)] ${i === first ? "w-6 bg-[var(--site-main)]" : "w-2 bg-[#C9D1D9] hover:bg-[#9AA5B1]"}`} />
          ))}
        </div>
      )}
    </div>
  );
}
