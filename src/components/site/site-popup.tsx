"use client";
// A pop-up message on the school's website (T20): centred on a computer, rising from the bottom on
// a phone (it never covers the whole screen). It closes by itself after `autoCloseSec` — the bar
// shows the time left and stops while the pointer or a finger is on it — or by ✕, Esc or a click
// outside. Used by the website (T20.2) and the admin's preview (T20.1).
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";

export type PopupView = { title: string; body: string | null; image: string | null; linkLabel: string | null; linkUrl: string | null; autoCloseSec: number };

export function SitePopup({ popup, onClose }: { popup: PopupView; onClose: () => void }) {
  const t = useTranslations("site.popup");
  const [paused, setPaused] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = "site-popup-title";

  useEffect(() => {
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const external = popup.linkUrl ? /^https?:\/\//i.test(popup.linkUrl) : false;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-4 motion-safe:animate-in motion-safe:fade-in" onClick={onClose} data-site-popup>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative max-h-[85vh] w-full overflow-hidden rounded-t-2xl bg-white text-[#1F2933] shadow-2xl sm:max-w-md sm:rounded-2xl motion-safe:animate-in motion-safe:slide-in-from-bottom-8 sm:motion-safe:zoom-in-95"
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
      >
        <button ref={close} type="button" onClick={onClose} aria-label={t("close")} title={t("close")} className="absolute right-2 top-2 z-10 grid size-9 place-items-center rounded-full bg-white/90 text-[#1F2933] shadow hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2">
          <X className="size-5" />
        </button>
        <div className="max-h-[85vh] overflow-y-auto">
          {popup.image && (
            // eslint-disable-next-line @next/next/no-img-element -- the school's own public picture
            <img src={popup.image} alt="" className="max-h-[50vh] w-full bg-[#F4F6F8] object-contain" />
          )}
          <div className="space-y-3 p-5 pr-12">
            <h2 id={titleId} className="text-xl font-bold leading-snug">{popup.title}</h2>
            {popup.body && <p className="whitespace-pre-line leading-7 text-[#3E4C59]">{popup.body}</p>}
            {popup.linkUrl && (
              <a
                href={popup.linkUrl}
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="inline-flex items-center rounded-lg bg-[var(--site-main,#0B6B4B)] px-4 py-2 font-semibold text-white hover:opacity-90"
                onClick={onClose}
              >
                {popup.linkLabel || t("more")}
              </a>
            )}
          </div>
        </div>
        {popup.autoCloseSec > 0 && (
          <div className="h-1 w-full bg-black/10" aria-hidden>
            <div
              className="h-full origin-left bg-[var(--site-main,#0B6B4B)]"
              style={{ animation: `site-popup-countdown ${popup.autoCloseSec}s linear forwards`, animationPlayState: paused ? "paused" : "running" }}
              onAnimationEnd={onClose}
            />
          </div>
        )}
        {popup.autoCloseSec > 0 && <p className="sr-only" aria-live="polite">{t("autoClose", { n: popup.autoCloseSec })}</p>}
      </div>
      <style>{"@keyframes site-popup-countdown { from { transform: scaleX(1) } to { transform: scaleX(0) } }"}</style>
    </div>
  );
}

/** How long after the page opens the pop-up appears. */
export const POPUP_DELAY_MS = 1000;
const SEEN = "site-popup-seen";
let seenThisVisit = false; // also when the browser keeps no session storage (private mode, blocked)

/** Has this visit (this browser tab, until it is closed) shown a pop-up already? */
function seen() {
  if (seenThisVisit) return true;
  try {
    return sessionStorage.getItem(SEEN) === "1";
  } catch {
    return false;
  }
}
function markSeen() {
  seenThisVisit = true;
  try {
    sessionStorage.setItem(SEEN, "1");
  } catch {
    // no storage: the variable above still stops it on the next page of this visit
  }
}

/** On the website: once a visit, a moment after the page opens (T20.2). */
export function SitePopupMount({ popup }: { popup: PopupView }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (seen()) return;
    const timer = window.setTimeout(() => {
      markSeen();
      setOpen(true);
    }, POPUP_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return open ? <SitePopup popup={popup} onClose={() => setOpen(false)} /> : null;
}
