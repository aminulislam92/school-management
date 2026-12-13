"use client";

// A committee member's window on the school's website (T6.8): the card's name opens it — the
// photo, name, post, mobile (only when ticked), both addresses (only when ticked), qualification
// and occupation. A native <dialog>: Esc, the close button or a click outside closes it, and the
// keyboard stays inside while it is open.
import { useRef } from "react";
import { BookOpen, Briefcase, Home, MapPin, Phone, X } from "lucide-react";

export type MemberWindowData = {
  name: string; post: string; photo: string | null; phone: string | null;
  presentAddress: string | null; permanentAddress: string | null; qualification: string | null; occupation: string | null;
};
export type MemberWindowLabels = { open: string; close: string; phone: string; presentAddress: string; permanentAddress: string; qualification: string; occupation: string };

/** `copy`: the card's second showing in the home page row's endless loop — out of the keyboard's way. */
export function MemberWindow({ m, labels, id, copy }: { m: MemberWindowData; labels: MemberWindowLabels; id: string; copy?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rows: [React.ReactNode, string, React.ReactNode][] = [
    ...(m.phone ? [[<Phone key="i" className="size-4" />, labels.phone, <a key="v" href={`tel:${m.phone}`} className="text-[var(--site-main)] hover:underline">{m.phone}</a>] as [React.ReactNode, string, React.ReactNode]] : []),
    ...(m.qualification ? [[<BookOpen key="i" className="size-4" />, labels.qualification, m.qualification] as [React.ReactNode, string, React.ReactNode]] : []),
    ...(m.occupation ? [[<Briefcase key="i" className="size-4" />, labels.occupation, m.occupation] as [React.ReactNode, string, React.ReactNode]] : []),
    ...(m.presentAddress ? [[<MapPin key="i" className="size-4" />, labels.presentAddress, m.presentAddress] as [React.ReactNode, string, React.ReactNode]] : []),
    ...(m.permanentAddress ? [[<Home key="i" className="size-4" />, labels.permanentAddress, m.permanentAddress] as [React.ReactNode, string, React.ReactNode]] : []),
  ];
  return (
    <>
      {/* the whole card opens it (the phone link on the card stays above, z-10) */}
      <button type="button" onClick={() => dialog.current?.showModal()} tabIndex={copy ? -1 : undefined} className="text-center font-semibold leading-snug after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-[var(--site-main)]" aria-haspopup="dialog" title={labels.open}>
        {m.name}
      </button>
      <dialog
        ref={dialog}
        id={`${id}-window`}
        aria-labelledby={`${id}-window-name`}
        onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] overflow-visible bg-transparent p-0 text-left text-[#17212B] backdrop:bg-black/50 open:motion-safe:animate-in open:motion-safe:fade-in open:motion-safe:zoom-in-95"
      >
        <div className="relative bg-white shadow-2xl">
          <div className="h-20 bg-[var(--site-main)]" aria-hidden />
          <button type="button" onClick={() => dialog.current?.close()} className="absolute right-2 top-2 grid size-9 place-items-center rounded-full text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white" aria-label={labels.close}>
            <X className="size-5" />
          </button>
          <div className="-mt-14 flex flex-col items-center px-6 text-center">
            <div className="grid size-28 place-items-center overflow-hidden rounded-full bg-[var(--site-tint)] ring-4 ring-white">
              {m.photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- the school's own small, already-resized photo
                <img src={m.photo} alt="" className="size-full object-cover" />
              ) : (
                <span className="text-4xl font-semibold text-[var(--site-main)]" aria-hidden>{[...m.name][0]}</span>
              )}
            </div>
            <h2 id={`${id}-window-name`} className="mt-3 text-xl font-bold leading-snug">{m.name}</h2>
            <p className="mt-1 font-medium text-[var(--site-main)]">{m.post}</p>
          </div>
          {rows.length > 0 && (
            <dl className="mx-6 mt-5 divide-y divide-[#E2E6EA] border-y border-[#E2E6EA] pb-0 text-sm">
              {rows.map(([icon, label, value]) => (
                <div key={label} className="flex gap-3 py-2.5">
                  <dt className="flex w-36 shrink-0 items-start gap-2 text-[#56616D]"><span className="mt-0.5 text-[var(--site-main)]" aria-hidden>{icon}</span>{label}</dt>
                  <dd className="min-w-0 whitespace-pre-line break-words">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="p-6 pt-4 text-center">
            <button type="button" onClick={() => dialog.current?.close()} className="inline-flex h-9 items-center rounded-md border border-[#E2E6EA] px-4 text-sm font-medium hover:bg-[#F4F6F8]">{labels.close}</button>
          </div>
        </div>
      </dialog>
    </>
  );
}
