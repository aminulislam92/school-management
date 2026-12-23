"use client";

// The product website's offer pop-up (set on /super/settings): it comes after 10 seconds, or as
// soon as the visitor has scrolled through half the page, whichever is first — centred on a
// computer, rising from the bottom on a phone. Closed (✕, Esc, a click outside, or its own
// buttons) it stays away for 7 days on that browser; a changed offer shows again. It doesn't come
// to someone filling in or having sent the demo request form. Focus moves into it and back.
import { useEffect, useRef, useState } from "react";

type Props = {
  label: string;
  title: string;
  lines: string[];
  until: string | null;
  cta: string;
  whatsapp: string | null;
  whatsappLabel: string;
  closeLabel: string;
  /** changes when the offer changes, so a new one shows even to those who closed the old */
  stamp: string;
};

const AFTER_MS = 10_000;
const AWAY_DAYS = 7;
const KEY = "pl-offer-closed";

function closedRecently(stamp: string) {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    const { at, s } = JSON.parse(raw) as { at: number; s: string };
    return s === stamp && Date.now() - at < AWAY_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

export function OfferPopup({ label, title, lines, until, cta, whatsapp, whatsappLabel, closeLabel, stamp }: Props) {
  const [open, setOpen] = useState(false);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (closedRecently(stamp)) return;
    let done = false;
    const show = () => {
      if (done) return;
      // not while the demo request form is in use, nor after it was sent
      const busy = document.getElementById("demo-request-done") || document.getElementById("demo-request-form")?.contains(document.activeElement);
      if (busy) return;
      done = true;
      back.current = document.activeElement as HTMLElement | null;
      setOpen(true);
      cleanup();
    };
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max > 0 && window.scrollY / max >= 0.5) show();
    };
    const timer = window.setTimeout(show, AFTER_MS);
    window.addEventListener("scroll", onScroll, { passive: true });
    const cleanup = () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
    return cleanup;
  }, [stamp]);

  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- close only reads refs and the stamp
  }, [open]);

  function close() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), s: stamp }));
    } catch {
      // a browser that keeps nothing: it may show again next time, which is fine
    }
    setOpen(false);
    back.current?.focus?.();
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0E3B2B]/45 p-0 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="offer-title"
        id="offer-popup"
        className="relative w-full max-w-md overflow-hidden rounded-t-3xl bg-white shadow-[0_30px_80px_-20px_rgba(0,0,0,0.5)] motion-safe:animate-[pl-in_0.45s_cubic-bezier(0.2,0.7,0.2,1)_both] sm:rounded-3xl"
      >
        {/* the alpona strip of the footer, our own drawing */}
        <svg width="100%" height="14" aria-hidden className="block">
          <defs>
            <pattern id="offer-alpona" width="44" height="14" patternUnits="userSpaceOnUse">
              <rect width="44" height="14" fill="#D9951A" />
              <path d="M22 2c3 3 3 7 0 10-3-3-3-7 0-10z" fill="#0E3B2B" />
              <circle cx="4" cy="7" r="1.6" fill="#0E3B2B" />
              <circle cx="40" cy="7" r="1.6" fill="#0E3B2B" />
            </pattern>
          </defs>
          <rect width="100%" height="14" fill="url(#offer-alpona)" />
        </svg>
        <button
          ref={closeBtn}
          type="button"
          onClick={close}
          aria-label={closeLabel}
          title={closeLabel}
          className="absolute right-3 top-6 grid size-9 place-items-center rounded-full text-[#56616D] hover:bg-[#EEF5F0] focus-visible:outline-2 focus-visible:outline-[#0E3B2B]"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <div className="px-6 pb-6 pt-5 sm:px-7">
          <p className="inline-flex rounded-full bg-[#FBF1DC] px-3 py-0.5 text-sm font-semibold text-[#7A4E00]">{label}</p>
          <h2 id="offer-title" className="mt-3 pr-8 text-2xl font-bold leading-snug text-[#0E3B2B]">{title}</h2>
          <ul className="mt-4 space-y-2.5 text-lg text-[#2C3833]">
            {lines.map((l) => (
              <li key={l} className="flex gap-2.5">
                <span className="mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-[#1F7A4D] text-white" aria-hidden>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
                </span>
                {l}
              </li>
            ))}
          </ul>
          {until && <p className="mt-4 text-sm font-semibold text-[#8F5D00]">{until}</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            <a href="#request" onClick={close} className="pl-breathe inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-[#0E3B2B] px-5 text-lg font-semibold text-white hover:bg-[#145C42]">
              {cta}
            </a>
            {whatsapp && (
              <a href={whatsapp} target="_blank" rel="noopener" onClick={close} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#CFDDD5] px-5 text-lg font-semibold text-[#0E3B2B] hover:bg-[#EEF5F0]">
                {whatsappLabel}
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
