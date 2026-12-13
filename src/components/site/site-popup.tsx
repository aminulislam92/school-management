"use client";
// A pop-up message on the school's website (T20): centred on a computer, rising from the bottom on
// a phone (it never covers the whole screen). It closes by itself after `autoCloseSec` — the bar
// shows the time left and stops while the pointer or a finger is on it — or by ✕ or a click
// outside. When the school has several showing, they come one after another: closing one (by hand
// or by itself) brings the next, ‹ › go back and forth, "১ / ৩" says where it is, and Esc or
// "close all" ends them. One with a picture alone (no title, no words) is the picture, big, the
// whole of it a link when there is one. Used by the website (T20.2) and the admin's preview (T20.1).
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export type PopupView = { title: string; body: string | null; image: string | null; linkLabel: string | null; linkUrl: string | null; autoCloseSec: number };
/** Where it stands among several: the n-th (from 1) of `total`, and the moves. */
export type PopupQueue = { n: number; total: number; prev: () => void; next: () => void; closeAll: () => void };

export function SitePopup({ popup, onClose, queue }: { popup: PopupView; onClose: () => void; queue?: PopupQueue }) {
  const t = useTranslations("site.popup");
  const [paused, setPaused] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = "site-popup-title";
  const several = !!queue && queue.total > 1;
  const pictureOnly = !!popup.image && !popup.title && !popup.body;
  const quit = queue?.closeAll ?? onClose;

  useEffect(() => close.current?.focus({ preventScroll: true }), []); // once, as it opens
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") quit();
      if (several && e.key === "ArrowLeft") queue.prev();
      if (several && e.key === "ArrowRight") queue.next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [quit, several, queue]);

  const external = popup.linkUrl ? /^https?:\/\//i.test(popup.linkUrl) : false;
  const linkProps = popup.linkUrl ? { href: popup.linkUrl, ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}), onClick: quit } : null;
  const picture = popup.image && (
    // eslint-disable-next-line @next/next/no-img-element -- the school's own public picture
    <img src={popup.image} alt={pictureOnly ? (popup.linkLabel ?? "") : ""} className={`w-full bg-[#F4F6F8] object-contain ${pictureOnly ? "max-h-[75vh]" : "max-h-[50vh]"}`} />
  );
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-4 motion-safe:animate-in motion-safe:fade-in" onClick={onClose} data-site-popup>
      <div
        role="dialog"
        aria-modal="true"
        {...(popup.title ? { "aria-labelledby": titleId } : { "aria-label": t("label") })}
        className={`relative max-h-[85vh] w-full overflow-hidden rounded-t-2xl bg-white text-[#1F2933] shadow-2xl sm:rounded-2xl motion-safe:animate-in motion-safe:slide-in-from-bottom-8 sm:motion-safe:zoom-in-95 ${pictureOnly ? "sm:max-w-2xl" : "sm:max-w-md"}`}
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
      >
        <button ref={close} type="button" onClick={onClose} aria-label={t("close")} title={t("close")} className="absolute right-2 top-2 z-10 grid size-9 place-items-center rounded-full bg-white/90 text-[#1F2933] shadow hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2">
          <X className="size-5" />
        </button>
        <div className={`overflow-y-auto ${several ? "max-h-[calc(85vh-3rem)]" : "max-h-[85vh]"}`}>
          {pictureOnly ? (
            linkProps ? <a {...linkProps} className="block focus-visible:outline-2 focus-visible:-outline-offset-4">{picture}</a> : picture
          ) : (
            <>
              {picture}
              <div className="space-y-3 p-5 pr-12">
                {popup.title && <h2 id={titleId} className="text-xl font-bold leading-snug">{popup.title}</h2>}
                {popup.body && <p className="whitespace-pre-line leading-7 text-[#3E4C59]">{popup.body}</p>}
                {linkProps && (
                  <a {...linkProps} className="inline-flex items-center rounded-lg bg-[var(--site-main,#0B6B4B)] px-4 py-2 font-semibold text-white hover:opacity-90">
                    {popup.linkLabel || t("more")}
                  </a>
                )}
              </div>
            </>
          )}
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
        {several && (
          <div className="flex h-12 items-center justify-between gap-2 border-t border-black/10 px-2">
            <button type="button" onClick={queue.prev} aria-label={t("prev")} title={t("prev")} className="grid size-9 place-items-center rounded-full hover:bg-black/5 focus-visible:outline-2"><ChevronLeft className="size-5" /></button>
            <span className="text-sm tabular-nums text-[#56616D]" aria-live="polite">{t("count", { n: queue.n, total: queue.total })}</span>
            <span className="flex items-center gap-1">
              <button type="button" onClick={queue.closeAll} className="rounded-md px-2 py-1 text-sm text-[#56616D] hover:bg-black/5 hover:text-[#1F2933] focus-visible:outline-2">{t("closeAll")}</button>
              <button type="button" onClick={queue.next} aria-label={t("next")} title={t("next")} className="grid size-9 place-items-center rounded-full hover:bg-black/5 focus-visible:outline-2"><ChevronRight className="size-5" /></button>
            </span>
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

/** On the website: once a visit, a moment after the page opens (T20.2); several one after another. */
export function SitePopupMount({ popups }: { popups: PopupView[] }) {
  const [at, setAt] = useState<number | null>(null); // which one is up; null: none (not yet, or all done)
  useEffect(() => {
    if (seen()) return;
    const timer = window.setTimeout(() => {
      markSeen();
      setAt(0);
    }, POPUP_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (at === null || !popups[at]) return null;
  const total = popups.length;
  const queue: PopupQueue = {
    n: at + 1, total,
    prev: () => setAt((i) => (i === null ? i : (i - 1 + total) % total)),
    next: () => setAt((i) => (i === null ? i : (i + 1) % total)),
    closeAll: () => setAt(null),
  };
  // closing one (✕, outside, its time up) brings the next; after the last, none. key: a fresh countdown and focus for each
  return <SitePopup key={at} popup={popups[at]} queue={queue} onClose={() => setAt((i) => (i === null || i + 1 >= total ? null : i + 1))} />;
}
