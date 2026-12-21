"use client";

// The product website's dots at the right edge, from 1280px up (where the page leaves room beside
// its content; smaller screens have the menu): the top bar, one per part of the page (start,
// problems solved, three big chores, admission, a school day, cards and certificates, from
// anywhere, all features, demo, website, pricing, contact) and the footer. The part under the
// middle of the screen has the big golden dot; hovering or focusing a dot shows its name; a click
// glides there (jumps, for visitors who asked for less motion). Each section on the page carries
// its part in data-dot. The white ring keeps the dots visible over the dark green parts too.
import { useEffect, useState } from "react";

type Dot = { key: string; href: string; text: string };

export function SectionDots({ label, dots }: { label: string; dots: Dot[] }) {
  const [active, setActive] = useState(dots[0]?.key);

  useEffect(() => {
    // a thin line across the middle of the screen: the section it crosses is where the visitor is;
    // at the very top the top bar, at the very bottom the footer (a short footer may never reach
    // the middle of the screen)
    let middle = dots[0]?.key;
    const decide = () => {
      const end = document.documentElement.scrollHeight - window.innerHeight;
      setActive(window.scrollY < 8 ? "topbar" : window.scrollY >= end - 8 ? "footer" : middle);
    };
    const watch = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const key = (e.target as HTMLElement).dataset.dot;
          if (e.isIntersecting && key) middle = key;
        }
        decide();
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    document.querySelectorAll<HTMLElement>("[data-dot]").forEach((el) => watch.observe(el));
    window.addEventListener("scroll", decide, { passive: true });
    return () => {
      watch.disconnect();
      window.removeEventListener("scroll", decide);
    };
  }, [dots]);

  const go = (e: React.MouseEvent, d: Dot) => {
    const el = document.querySelector(d.href);
    if (!el) return;
    e.preventDefault();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", d.href);
  };

  return (
    <nav aria-label={label} className="fixed right-4 top-1/2 z-20 hidden -translate-y-1/2 xl:block 2xl:right-6">
      <ul className="flex flex-col items-center gap-1">
        {dots.map((d) => {
          const on = d.key === active;
          return (
            <li key={d.key}>
              <a
                href={d.href}
                onClick={(e) => go(e, d)}
                aria-current={on ? "true" : undefined}
                id={`dot-${d.key}`}
                className="group relative grid size-7 place-items-center rounded-full outline-none"
              >
                <span
                  className={`pointer-events-none absolute right-full mr-2 whitespace-nowrap rounded-full border border-[#CFDDD5] bg-white px-3 py-1 text-sm font-semibold text-[#0E3B2B] opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100`}
                >
                  {d.text}
                </span>
                <span
                  aria-hidden
                  className={`block rounded-full ring-2 ring-white transition-all duration-300 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-[#0E3B2B] ${
                    on ? "size-4 bg-[#D9951A] shadow-[0_0_0_5px_rgba(217,149,26,0.22)]" : "size-2.5 bg-[#8FA79B] group-hover:bg-[#0E3B2B]"
                  }`}
                />
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
