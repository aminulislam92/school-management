"use client";

// The gallery on a school's public pages: photos (a sliding row on the home page, a grid on
// /gallery) that open big in a viewer — ‹ ›, the arrow keys, a swipe, Esc to close — and YouTube
// videos that play in the same kind of viewer (youtube-nocookie: no YouTube cookies until played).
// The home page's photo row moves by itself, a photo every 4 seconds, round and round (the same
// ScrollRow as the facilities: it stops for good once the visitor moves it, and holds still while
// the viewer is open).
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play, X } from "lucide-react";
import { ScrollRow } from "./scroll-row";
import { RowPause } from "./row-pause";

export type ViewPhoto = { id: number; thumb: string; full: string; caption: string | null; album: string | null; day: string };
export type ViewVideo = { id: number; thumb: string; embed: string; title: string; day: string };
export type GalleryLabels = { close: string; prev: string; next: string; of: string; open: string; play: string; row: string; dot: string; dots: string };

function Viewer({ open, onClose, children, labels, onPrev, onNext, count }: {
  open: boolean; onClose: () => void; children: React.ReactNode; labels: GalleryLabels; onPrev?: () => void; onNext?: () => void; count?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef<number | null>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={dialog} onClose={onClose} aria-label={labels.open}
      className="m-0 h-dvh max-h-none w-dvw max-w-none bg-black/90 p-0 text-white backdrop:bg-black/80"
      onKeyDown={(e) => { if (e.key === "ArrowLeft") onPrev?.(); if (e.key === "ArrowRight") onNext?.(); }}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX); if (dx > 50) onPrev?.(); if (dx < -50) onNext?.(); touch.current = null; }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {open && (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-sm text-white/70">{count}</span>
            <button type="button" onClick={onClose} aria-label={labels.close} autoFocus className="grid size-10 place-items-center rounded-full hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"><X className="size-6" /></button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4 sm:px-16" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            {children}
            {onPrev && <button type="button" onClick={onPrev} aria-label={labels.prev} className="absolute left-2 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/25 sm:grid"><ChevronLeft className="size-7" /></button>}
            {onNext && <button type="button" onClick={onNext} aria-label={labels.next} className="absolute right-2 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/25 sm:grid"><ChevronRight className="size-7" /></button>}
          </div>
        </div>
      )}
    </dialog>
  );
}

const ofText = (t: string, n: number, all: number) => t.replace("{n}", String(n)).replace("{all}", String(all));

export function PhotoGallery({ photos, layout, labels }: { photos: ViewPhoto[]; layout: "row" | "grid"; labels: GalleryLabels }) {
  const [at, setAt] = useState<number | null>(null);
  const go = useCallback((step: number) => setAt((i) => (i === null ? i : (i + step + photos.length) % photos.length)), [photos.length]);
  // copy: the same tile once more for the endless loop — hidden from screen readers and the keyboard, but a click still opens it
  const tile = (p: ViewPhoto, i: number, copy?: boolean) => (
    <button type="button" onClick={() => setAt(i)} tabIndex={copy ? -1 : undefined} className="group block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)]" aria-label={`${labels.open}: ${p.caption ?? p.day}`}>
      <span className="block aspect-[4/3] overflow-hidden bg-[var(--site-tint)]">
        {/* eslint-disable-next-line @next/next/no-img-element -- the school's own small thumbnail */}
        <img src={p.thumb} alt={p.caption ?? ""} loading="lazy" className="size-full object-cover transition duration-300 group-hover:scale-105" />
      </span>
      {(p.caption || layout === "grid") && <span className="mt-2 block truncate text-sm font-medium">{p.caption}</span>}
      <span className="block text-xs text-[#56616D]">{p.day}</span>
    </button>
  );
  const p = at === null ? null : photos[at];
  const item = "w-[70%] shrink-0 snap-start sm:w-[40%] md:w-[31%] lg:w-[23.5%]";
  return (
    <RowPause value={at !== null}>
      {layout === "row" ? (
        <ScrollRow label={labels.row} prev={labels.prev} next={labels.next} auto={{ seconds: 4, dot: labels.dot, dots: labels.dots }}
          copy={photos.map((ph, i) => <li key={`copy-${ph.id}`} aria-hidden className={item}>{tile(ph, i, true)}</li>)}>
          {photos.map((ph, i) => <li key={ph.id} className={item}>{tile(ph, i)}</li>)}
        </ScrollRow>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{photos.map((ph, i) => <li key={ph.id}>{tile(ph, i)}</li>)}</ul>
      )}
      <Viewer open={p !== null} onClose={() => setAt(null)} labels={labels} onPrev={photos.length > 1 ? () => go(-1) : undefined} onNext={photos.length > 1 ? () => go(1) : undefined}
        count={at === null ? "" : ofText(labels.of, at + 1, photos.length)}>
        {p && (
          <figure className="flex max-h-full flex-col items-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- the school's own photo */}
            <img src={p.full} alt={p.caption ?? ""} className="max-h-[calc(100dvh-9rem)] max-w-full object-contain" />
            <figcaption className="mt-3 text-center text-sm">
              {p.caption && <span className="block font-medium">{p.caption}</span>}
              <span className="text-white/70">{[p.album, p.day].filter(Boolean).join(" · ")}</span>
            </figcaption>
          </figure>
        )}
      </Viewer>
    </RowPause>
  );
}

export function VideoGallery({ videos, layout, labels }: { videos: ViewVideo[]; layout: "row" | "grid"; labels: GalleryLabels }) {
  const [at, setAt] = useState<number | null>(null);
  const tile = (v: ViewVideo, i: number) => (
    <button type="button" onClick={() => setAt(i)} className="group block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)]" aria-label={`${labels.play}: ${v.title}`}>
      <span className="relative block aspect-video overflow-hidden bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own thumbnail */}
        <img src={v.thumb} alt="" loading="lazy" className="size-full object-cover opacity-90 transition group-hover:opacity-100" />
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid size-14 place-items-center rounded-full bg-black/55 text-white ring-2 ring-white/80 transition group-hover:bg-[var(--site-main)]"><Play className="ml-1 size-6 fill-current" /></span>
        </span>
      </span>
      <span className="mt-2 line-clamp-2 block text-sm font-medium leading-snug">{v.title}</span>
      <span className="block text-xs text-[#56616D]">{v.day}</span>
    </button>
  );
  const v = at === null ? null : videos[at];
  return (
    <>
      {layout === "row" ? (
        <ScrollRow label={labels.row} prev={labels.prev} next={labels.next}>
          {videos.map((x, i) => <li key={x.id} className="w-[80%] shrink-0 snap-start sm:w-[45%] md:w-[31%] lg:w-[31.5%]">{tile(x, i)}</li>)}
        </ScrollRow>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{videos.map((x, i) => <li key={x.id}>{tile(x, i)}</li>)}</ul>
      )}
      <Viewer open={v !== null} onClose={() => setAt(null)} labels={labels}>
        {v && (
          <figure className="w-full max-w-5xl">
            <div className="aspect-video w-full bg-black">
              <iframe src={v.embed} title={v.title} className="size-full" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
            </div>
            <figcaption className="mt-3 text-center text-sm font-medium">{v.title}</figcaption>
          </figure>
        )}
      </Viewer>
    </>
  );
}
