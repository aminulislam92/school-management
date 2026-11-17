"use client";

// A row of cards that slides sideways: the browser's own scrolling (a finger, a trackpad, the
// keyboard) snapping to the cards, plus ‹ › buttons that move it by a screenful. The buttons hide
// at the ends and when everything fits. It never moves by itself.
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function ScrollRow({ children, label, prev, next }: { children: React.ReactNode; label: string; prev: string; next: string }) {
  const list = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const check = () => setEnds({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
    check();
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      el.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, []);

  const move = (dir: number) => list.current?.scrollBy({ left: dir * list.current.clientWidth * 0.9, behavior: "smooth" });
  const button = "absolute top-1/2 z-10 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-[#D5DBE1] bg-white text-[#17212B] shadow-md hover:bg-[var(--site-tint)] focus-visible:outline-2 focus-visible:outline-[var(--site-main)] sm:grid";

  return (
    <div className="relative">
      <ul ref={list} aria-label={label} tabIndex={0}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-4 pt-2 [scrollbar-width:thin] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--site-main)]">
        {children}
      </ul>
      {!ends.start && (
        <button type="button" onClick={() => move(-1)} aria-label={prev} className={`${button} -left-5`}><ChevronLeft className="size-5" aria-hidden /></button>
      )}
      {!ends.end && (
        <button type="button" onClick={() => move(1)} aria-label={next} className={`${button} -right-5`}><ChevronRight className="size-5" aria-hidden /></button>
      )}
    </div>
  );
}
