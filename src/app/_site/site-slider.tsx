"use client";

// The picture slider at the top of a school's home page. The school picks how the pictures change
// (website settings, src/server/school/slider-settings.ts): a fade, a slide, a slow zoom (Ken Burns)
// or zoom and slide, and how many seconds each stays. Visitors who asked their device for less
// motion get a slow fade at half the speed (slower, not stopped).
// The time runs as the active dot filling up (globals.css .site-slider-fill): when it is full the
// next picture comes. It pauses while the pointer, a finger or the keyboard is on the slider or the
// tab is hidden, and goes on from where it stopped. ‹ › and the dots move by hand; on a phone the
// dots and a swipe do (no ‹ ›: they would sit on a banner's words) — with a sliding effect the
// picture follows the finger. Only the first picture loads with the page; each next one loads just
// before its turn (or when asked for), so a phone on mobile data doesn't pay for all of them.
// One picture: no controls (a zoom effect still zooms it slowly once).
// `isolate`: the pictures' and buttons' z-index stay inside the slider — the signboard that rises
// over the slider's lower part (school-home.tsx) must stay on top.
import { useCallback, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { slides as slidesWith, zooms as zoomsWith, type SliderEffect } from "@/server/school/slider-settings";

export type Slide = { url: string; caption: string | null };
type Labels = { prev: string; next: string; show: string; picture: string; slider: string };

const MOVE_MS = 700;

// what the device and the tab say, read the React way (no state set inside an effect); the server
// render assumes motion is fine and the tab is visible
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

export function SiteSlider({ slides, labels, effect = "FADE", seconds = 5 }: { slides: Slide[]; labels: Labels; effect?: SliderEffect; seconds?: number }) {
  const n = slides.length;
  const many = n > 1;
  const [at, setAt] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  const [dir, setDir] = useState<1 | -1>(1);
  const [turn, setTurn] = useState(0); // counts every change: restarts the fill and the zoom
  const [shown, setShown] = useState<number[]>(() => slides.map(() => 0));
  const [loaded, setLoaded] = useState(() => new Set([0, 1 % Math.max(n, 1)]));
  const [held, setHeld] = useState(false); // pointer / finger / keyboard on it
  const reduce = useSyncExternalStore(onMotion, () => window.matchMedia(REDUCE).matches, () => false);
  const hidden = useSyncExternalStore(onVisibility, () => document.visibilityState !== "visible", () => false);
  const [drag, setDrag] = useState<number | null>(null); // px, while a finger moves a sliding slider
  const touch = useRef<number | null>(null);

  const fx: SliderEffect = reduce ? "FADE" : effect;
  const sliding = slidesWith(fx);
  const zooming = zoomsWith(fx);
  const ms = seconds * 1000 * (reduce ? 2 : 1);
  const mod = useCallback((i: number) => ((i % n) + n) % n, [n]);
  const load = useCallback((...is: number[]) => setLoaded((s) => (is.every((i) => s.has(mod(i))) ? s : new Set([...s, ...is.map(mod)]))), [mod]);

  const go = useCallback(
    (to: number, d?: 1 | -1) => {
      const i = mod(to);
      if (i === at) return;
      const step: 1 | -1 = d ?? (i > at ? 1 : -1);
      load(i, i + 1);
      const move = () => {
        setPrev(at);
        setAt(i);
        setTurn((x) => x + 1);
        setShown((s) => s.map((v, k) => (k === i ? v + 1 : v)));
      };
      // a sliding slider going the other way: first put the waiting pictures on that side (no
      // animation), then slide — so the picture comes in from the side it is going to
      if (sliding && step !== dir) {
        setPrev(null); // the last picture out mustn't fly across to the other side
        setDir(step);
        requestAnimationFrame(() => requestAnimationFrame(move));
      } else move();
    },
    [at, dir, load, mod, sliding],
  );

  if (!n) return null;
  const paused = held || hidden;

  const figureStyle = (i: number): CSSProperties => {
    if (!sliding) return {};
    const animate = drag === null && (i === at || i === prev);
    let x: string;
    if (drag !== null && i === at) x = `${drag}px`;
    else if (drag !== null && i === mod(at + 1) && drag < 0) x = `calc(100% + ${drag}px)`;
    else if (drag !== null && i === mod(at - 1) && drag > 0) x = `calc(-100% + ${drag}px)`;
    else if (i === at) x = "0%";
    else if (i === prev) x = dir > 0 ? "-100%" : "100%";
    else x = dir > 0 ? "100%" : "-100%";
    return { transform: `translateX(${x})`, transition: animate ? `transform ${MOVE_MS}ms cubic-bezier(0.25, 0.8, 0.25, 1)` : "none" };
  };
  const visible = (i: number) => (sliding ? i === at || i === prev || (drag !== null && (i === mod(at + 1) || i === mod(at - 1))) : true);

  return (
    <div
      className={`group/slider relative isolate size-full overflow-hidden ${paused ? "site-slider-held" : ""}`}
      style={{ "--slide-ms": `${ms}ms` } as CSSProperties}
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
        if (many) load(at - 1, at + 1);
      }}
      onTouchMove={(e) => {
        if (sliding && many && touch.current !== null) setDrag(e.touches[0].clientX - touch.current);
      }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX);
        touch.current = null;
        setDrag(null);
        setHeld(false);
        if (many && Math.abs(dx) > 40) go(dx < 0 ? at + 1 : at - 1, dx < 0 ? 1 : -1);
      }}
      id="site-slider"
      data-effect={fx}
    >
      {slides.map((s, i) => (
        <figure
          key={s.url}
          className={`absolute inset-0 m-0 ${sliding ? "" : `transition-opacity ease-in-out ${i === at ? "opacity-100" : "opacity-0"}`} ${i === at ? "z-10" : "z-0"} ${visible(i) ? "" : "invisible"}`}
          style={{ ...figureStyle(i), ...(sliding ? {} : { transitionDuration: reduce ? "1500ms" : "1000ms" }) }}
          aria-hidden={i !== at}
          role="group"
          aria-roledescription="slide"
          aria-label={labels.picture.replace("{n}", String(i + 1)).replace("{of}", String(n))}
        >
          {loaded.has(i) && (
            // a new box each time this picture comes back, so the slow zoom starts again
            <div key={zooming ? shown[i] : 0} className={`size-full ${zooming && (i === at || i === prev) ? "site-slider-zoom" : ""}`} style={zooming ? ({ "--slide-ms": `${ms + 1500}ms` } as CSSProperties) : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element -- our own pictures, already cut to size */}
              <img src={s.url} alt={s.caption ?? ""} className="size-full object-cover" fetchPriority={i === 0 ? "high" : "low"} loading={i === 0 ? "eager" : "lazy"} decoding="async" draggable={false} />
            </div>
          )}
        </figure>
      ))}

      {many && (
        <>
          {([-1, 1] as const).map((step) => (
            <button key={step} type="button" onClick={() => go(at + step, step)} aria-label={step < 0 ? labels.prev : labels.next} id={step < 0 ? "slider-prev" : "slider-next"}
              className={`absolute top-1/2 z-20 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white backdrop-blur-sm transition hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-white sm:grid sm:size-11 ${step < 0 ? "left-2 sm:left-3" : "right-2 sm:right-3"}`}>
              {step < 0 ? <ChevronLeft className="size-5 sm:size-6" aria-hidden /> : <ChevronRight className="size-5 sm:size-6" aria-hidden />}
            </button>
          ))}
        </>
      )}

      {(many || slides[at].caption) && (
        // clear of the signboard that overlaps the slider's lower left (phone: at the top)
        <div className="absolute right-2 top-2 z-20 flex max-w-[80%] flex-col items-end gap-2 sm:right-3 sm:bottom-20 sm:top-auto lg:bottom-5">
          {slides[at].caption && (
            <p key={turn} className="site-slider-caption rounded bg-black/55 px-3 py-1.5 text-right text-sm font-medium text-white backdrop-blur-sm sm:text-base" aria-live={held ? "polite" : "off"}>
              {slides[at].caption}
            </p>
          )}
          {many && (
            <div className="flex gap-1.5 rounded-full bg-black/30 px-2 py-1.5 backdrop-blur-sm">
              {slides.map((_, i) => (
                <button key={i} type="button" onClick={() => go(i)} aria-label={labels.show.replace("{n}", String(i + 1))} aria-current={i === at || undefined}
                  className={`relative h-2 overflow-hidden rounded-full transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${i === at ? "w-6 bg-white/45" : "w-2 bg-white/55 hover:bg-white/80"}`}>
                  {/* the time this picture has left: fills up, then the next one comes */}
                  {i === at && <span key={turn} className="site-slider-fill absolute inset-0 rounded-full bg-white" onAnimationEnd={() => go(at + 1, 1)} aria-hidden />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
