"use client";

// The product website's menu on phones and tablets (the full menu shows from lg up): a ☰ button at
// the header's left, turning into ✕ while open, that drops the section links down as a panel across
// the header's width (placed by the header, not the button, so it never runs off a narrow screen;
// from sm up a 288px panel under the button). It closes when a link is chosen, on Escape, or on a
// tap outside.
import { useEffect, useRef } from "react";

export function MobileMenu({ label, open, links }: { label: string; open: string; links: { href: string; text: string }[] }) {
  const box = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (e: Event) => {
      const el = box.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details ref={box} className="group lg:hidden">
      <summary
        aria-label={open}
        title={open}
        className="grid size-11 cursor-pointer list-none place-items-center rounded-xl border border-[#CFDDD5] text-[#0E3B2B] transition-colors hover:border-[#0E3B2B] hover:bg-[#EEF5F0] group-open:border-[#0E3B2B] group-open:bg-[#0E3B2B] group-open:text-white group-open:hover:bg-[#145C42] [&::-webkit-details-marker]:hidden"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden className="group-open:hidden">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden className="hidden group-open:block">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </summary>
      <nav aria-label={label} className="pl-menu absolute inset-x-3 top-full z-30 mt-1 flex flex-col overflow-hidden rounded-2xl border border-[#CFDDD5] bg-white shadow-[0_18px_40px_-12px_rgba(14,59,43,0.35)] sm:left-6 sm:right-auto sm:w-72">
        {links.map((l) => (
          <a
            key={l.href}
            href={l.href}
            onClick={() => box.current && (box.current.open = false)}
            className="border-[#E3ECE7] px-5 py-3 text-lg text-[#0E3B2B] outline-none transition-colors hover:bg-[#0E3B2B] hover:text-white focus-visible:bg-[#0E3B2B] focus-visible:text-white [&:not(:last-child)]:border-b"
          >
            {l.text}
          </a>
        ))}
      </nav>
    </details>
  );
}
