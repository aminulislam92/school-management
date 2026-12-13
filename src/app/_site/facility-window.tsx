"use client";

// A facility's window on the school's website: a card (on the home page row or on /facilities)
// opens it — the big picture, the name and the whole description. A native <dialog>: ✕, Esc or a
// click outside closes it, and the keyboard stays inside while it is open. ‹ ›, the arrow keys or a
// swipe go to the previous / next facility, round and round.
// The address gets ?facility=<id> while it is open, so the link can be shared (it opens the page
// with the window up), and the phone's Back button closes the window instead of leaving the page.
// The cards don't need any script of their own: each has a button with data-facility=<index>, and
// a click anywhere inside this wrapper is caught here. While the window is open the row behind it
// stops moving by itself (RowPause).
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { RowPause } from "./row-pause";

export type FacilityView = { id: number; name: string; description: string | null; img: string | null; counter: string };
export type FacilityWindowLabels = { close: string; prev: string; next: string };

const PARAM = "facility";
const CHANGED = "site-facility-url"; // our own pushState/replaceState don't fire popstate: we say it ourselves

const subscribe = (cb: () => void) => {
  window.addEventListener("popstate", cb);
  window.addEventListener(CHANGED, cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener(CHANGED, cb);
  };
};
const fromUrl = () => new URLSearchParams(window.location.search).get(PARAM);

function urlWith(id: number | null) {
  const u = new URL(window.location.href);
  if (id == null) u.searchParams.delete(PARAM);
  else u.searchParams.set(PARAM, String(id));
  return u.pathname + u.search + u.hash;
}

export function FacilityWindow({ items, labels, children }: { items: FacilityView[]; labels: FacilityWindowLabels; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pushed = useRef(false); // we added a history entry when it opened: closing goes Back to it
  const touch = useRef<{ x: number; y: number } | null>(null);
  const wanted = useSyncExternalStore(subscribe, fromUrl, () => null); // the id in the address
  const found = wanted == null ? -1 : items.findIndex((f) => String(f.id) === wanted);
  const index = found < 0 ? null : found;
  const f = index == null ? null : items[index];
  const n = items.length;

  const open = useCallback((i: number) => {
    if (!items[i]) return;
    window.history.pushState(null, "", urlWith(items[i].id));
    pushed.current = true;
    window.dispatchEvent(new Event(CHANGED));
  }, [items]);

  const go = useCallback((dir: number) => {
    if (index == null || n < 2) return;
    window.history.replaceState(null, "", urlWith(items[(index + dir + n) % n].id));
    window.dispatchEvent(new Event(CHANGED));
  }, [index, items, n]);

  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back(); // popstate: the address loses ?facility, the window closes
    } else {
      window.history.replaceState(null, "", urlWith(null)); // opened from a shared link: nothing to go Back to
      window.dispatchEvent(new Event(CHANGED));
    }
  }, []);

  // the address decides: open the dialog when it names a facility, close it when it doesn't
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (index != null && !d.open) d.showModal();
    if (index == null && d.open) d.close();
    if (index == null) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden"; // the page behind doesn't scroll under a finger
    return () => { root.style.overflow = before; };
  }, [index]);

  // Back, then Forward: the window comes back, but closing it now must not go Back again
  useEffect(() => {
    const onPop = () => { if (!fromUrl()) pushed.current = false; };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const pick = (e: React.MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-facility]");
    if (b) open(Number(b.dataset.facility));
  };

  const arrow = "grid size-10 place-items-center rounded-full text-[#17212B] hover:bg-[var(--site-tint)] focus-visible:outline-2 focus-visible:outline-[var(--site-main)]";

  return (
    <RowPause value={index != null}>
      <div onClick={pick}>{children}</div>
      <dialog
        ref={dialog}
        aria-labelledby="facility-window-name"
        onCancel={(e) => { e.preventDefault(); close(); }}
        onClose={() => { if (index != null) close(); }}
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
          if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
        }}
        onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={(e) => {
          const s = touch.current;
          touch.current = null;
          if (!s) return;
          const dx = e.changedTouches[0].clientX - s.x;
          const dy = e.changedTouches[0].clientY - s.y;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
        }}
        // on a phone a sheet rising from the bottom; on a bigger screen a box in the middle
        className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-visible bg-transparent p-0 text-left text-[#17212B] backdrop:bg-black/60 open:motion-safe:animate-in open:motion-safe:fade-in open:motion-safe:slide-in-from-bottom-10 sm:m-auto sm:max-h-[90dvh] sm:w-[min(44rem,calc(100vw-2rem))] sm:open:motion-safe:slide-in-from-bottom-0 sm:open:motion-safe:zoom-in-95"
      >
        {f && (
          <div className="relative flex max-h-[92dvh] flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-h-[90dvh] sm:rounded-lg">
            <button type="button" onClick={close} aria-label={labels.close}
              className="absolute right-2 top-2 z-10 grid size-9 place-items-center rounded-full bg-black/45 text-white hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-white">
              <X className="size-5" aria-hidden />
            </button>
            <div className="overflow-y-auto overscroll-contain">
              <div key={f.id} className="motion-safe:animate-in motion-safe:fade-in">
                <div className="aspect-[4/3] bg-[var(--site-tint)]">
                  {f.img ? (
                    // eslint-disable-next-line @next/next/no-img-element -- the school's own resized picture
                    <img src={f.img} alt="" className="size-full object-cover" />
                  ) : (
                    <div className="size-full bg-[repeating-linear-gradient(135deg,var(--site-tint)_0_18px,white_18px_36px)]" aria-hidden />
                  )}
                </div>
                <div className="p-5 sm:p-6">
                  <h2 id="facility-window-name" className="text-xl font-bold leading-snug sm:text-2xl">{f.name}</h2>
                  {f.description && <p className="mt-2 whitespace-pre-line leading-7 text-[#3E4954]">{f.description}</p>}
                </div>
              </div>
            </div>
            {n > 1 && (
              <div className="flex items-center justify-between gap-2 border-t border-[#E2E6EA] px-3 py-2">
                <button type="button" onClick={() => go(-1)} aria-label={labels.prev} className={arrow}><ChevronLeft className="size-5" aria-hidden /></button>
                <span className="text-sm tabular-nums text-[#56616D]" aria-live="polite">{f.counter}</span>
                <button type="button" onClick={() => go(1)} aria-label={labels.next} className={arrow}><ChevronRight className="size-5" aria-hidden /></button>
              </div>
            )}
          </div>
        )}
      </dialog>
    </RowPause>
  );
}
