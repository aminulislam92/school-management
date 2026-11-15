"use client";

// The picture slider at the top of a school's home page: the pictures fade one into the next every
// 5 seconds (10 for visitors who asked their device for less motion — slower, not stopped), and stop
// while the pointer, a finger or the keyboard is on them or the tab is hidden. ‹ › and the dots
// move by hand; on a phone the dots and a swipe do (no ‹ ›: they would sit on a banner's words). Only the first picture loads with the page; each next one
// loads just before its turn (or when asked for), so a phone on mobile data doesn't pay for all of them.
// One picture: no controls, it just stands there.
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export type Slide = { url: string; caption: string | null };
type Labels = { prev: string; next: string; show: string; picture: string; slider: string };

export function SiteSlider({ slides, labels }: { slides: Slide[]; labels: Labels }) {
  const [at, setAt] = useState(0);
  const [loaded, setLoaded] = useState(() => new Set([0, 1 % slides.length]));
  const [held, setHeld] = useState(false); // pointer / finger / keyboard on it
  const touch = useRef<number | null>(null);
  const many = slides.length > 1;

  const go = useCallback(
    (to: number) => {
      const i = (to + slides.length) % slides.length;
      setLoaded((s) => (s.has(i) && s.has((i + 1) % slides.length) ? s : new Set([...s, i, (i + 1) % slides.length])));
      setAt(i);
    },
    [slides.length],
  );

  useEffect(() => {
    if (!many || held) return;
    const slow = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") go(at + 1);
    }, slow ? 10_000 : 5_000);
    return () => window.clearInterval(timer);
  }, [at, held, many, go]);

  if (!slides.length) return null;
  return (
    <div
      className="group/slider relative size-full"
      role="region"
      aria-roledescription="carousel"
      aria-label={labels.slider}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      onTouchStart={(e) => {
        touch.current = e.touches[0].clientX;
        setHeld(true);
      }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX);
        if (Math.abs(dx) > 40) go(dx < 0 ? at + 1 : at - 1);
        touch.current = null;
        setHeld(false);
      }}
      id="site-slider"
    >
      {slides.map((s, i) => (
        <figure key={s.url} className={`absolute inset-0 m-0 transition-opacity duration-1000 ease-in-out ${i === at ? "opacity-100" : "opacity-0"}`}
          aria-hidden={i !== at} role="group" aria-roledescription="slide" aria-label={labels.picture.replace("{n}", String(i + 1)).replace("{of}", String(slides.length))}>
          {loaded.has(i) && (
            // eslint-disable-next-line @next/next/no-img-element -- our own pictures, already cut to size
            <img src={s.url} alt={s.caption ?? ""} className="size-full object-cover" fetchPriority={i === 0 ? "high" : "low"} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
          )}
        </figure>
      ))}

      {many && (
        <>
          {[-1, 1].map((step) => (
            <button key={step} type="button" onClick={() => go(at + step)} aria-label={step < 0 ? labels.prev : labels.next} id={step < 0 ? "slider-prev" : "slider-next"}
              className={`absolute top-1/2 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white backdrop-blur-sm transition hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-white sm:grid sm:size-11 ${step < 0 ? "left-2 sm:left-3" : "right-2 sm:right-3"}`}>
              {step < 0 ? <ChevronLeft className="size-5 sm:size-6" aria-hidden /> : <ChevronRight className="size-5 sm:size-6" aria-hidden />}
            </button>
          ))}
        </>
      )}

      {(many || slides[at].caption) && (
        // clear of the signboard that overlaps the slider's lower left (phone: at the top)
        <div className="absolute right-2 top-2 flex max-w-[80%] flex-col items-end gap-2 sm:right-3 sm:bottom-20 sm:top-auto lg:bottom-5">
          {slides[at].caption && (
            <p className="rounded bg-black/55 px-3 py-1.5 text-right text-sm font-medium text-white backdrop-blur-sm sm:text-base" aria-live={held ? "polite" : "off"}>
              {slides[at].caption}
            </p>
          )}
          {many && (
            <div className="flex gap-1.5 rounded-full bg-black/30 px-2 py-1.5 backdrop-blur-sm">
              {slides.map((_, i) => (
                <button key={i} type="button" onClick={() => go(i)} aria-label={labels.show.replace("{n}", String(i + 1))} aria-current={i === at || undefined}
                  className={`h-2 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${i === at ? "w-6 bg-white" : "w-2 bg-white/55 hover:bg-white/80"}`} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
