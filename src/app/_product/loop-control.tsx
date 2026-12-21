"use client";

// What the product website's two self-playing pieces share (hero-live.tsx, type-loop.tsx): when may
// they move, and the button to pause them. They move only while (1) the visitor hasn't paused them,
// (2) the pointer or keyboard focus isn't on them (to read in peace), (3) at least a third of them
// is on screen and (4) the browser tab is in front — and never for visitors who asked their device
// for less motion. The button shows for them too, since the cards still float softly for them.
// The pause is one for the whole page: either button pauses both pieces and also the gentle
// floating of cards and breathing of buttons (globals.css .pl-float/.pl-breathe), through
// <html data-motion="paused">.
import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";

const motion = { paused: false, subs: new Set<() => void>() };
function setPagePaused(v: boolean) {
  motion.paused = v;
  if (v) document.documentElement.dataset.motion = "paused";
  else delete document.documentElement.dataset.motion;
  motion.subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  motion.subs.add(f);
  return () => motion.subs.delete(f);
};

export function useLoop(box: RefObject<HTMLElement | null>) {
  const [reduced, setReduced] = useState<boolean | null>(null); // null until we know (the server doesn't)
  const paused = useSyncExternalStore(subscribe, () => motion.paused, () => false);
  const [held, setHeld] = useState(false);
  const [seen, setSeen] = useState(false);
  const [front, setFront] = useState(true);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    const tab = () => setFront(document.visibilityState === "visible");
    tab();
    document.addEventListener("visibilitychange", tab);
    const el = box.current;
    const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.33 });
    if (el) watch.observe(el);
    return () => {
      media.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", tab);
      watch.disconnect();
    };
  }, [box]);

  const hold = {
    onMouseEnter: () => setHeld(true),
    onMouseLeave: () => setHeld(false),
    onFocus: () => setHeld(true),
    onBlur: (e: React.FocusEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
    },
  };
  return { running: reduced === false && !paused && !held && seen && front, reduced, paused, setPaused: setPagePaused, hold };
}

export function PauseButton({ paused, onToggle, labels, className = "" }: { paused: boolean; onToggle: () => void; labels: { pause: string; play: string }; className?: string }) {
  const label = paused ? labels.play : labels.pause;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={paused}
      aria-label={label}
      title={label}
      className={`grid size-9 place-items-center rounded-full border border-[#CFDDD5] bg-white/95 text-[#0E3B2B] shadow-sm transition-colors hover:bg-[#EEF5F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E3B2B] ${className}`}
    >
      {paused ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="5" y="4" width="5" height="16" rx="1.2" /><rect x="14" y="4" width="5" height="16" rx="1.2" /></svg>
      )}
    </button>
  );
}
