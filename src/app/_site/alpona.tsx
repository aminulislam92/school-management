// Alpona (আলপনা) on a school's public pages, drawn here as small SVGs in the school's colour
// (currentColor): a mark under each section's heading, a lotus flower for the signboard and the
// messages, and a border like a sari's edge on top of the footer. Decoration only: hidden from
// screen readers, never in the way of a click.

/** Under a section's heading: a lotus bud with a line and dots on each side. */
export function AlponaMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 16" className={className} aria-hidden fill="currentColor">
      <path d="M8 8h44M88 8h44" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="3" cy="8" r="2.2" /><circle cx="137" cy="8" r="2.2" />
      <circle cx="22" cy="8" r="1.4" /><circle cx="118" cy="8" r="1.4" />
      <circle cx="38" cy="8" r="1.4" /><circle cx="102" cy="8" r="1.4" />
      <path d="M70 .8c5 3.6 5 10.8 0 14.4-5-3.6-5-10.8 0-14.4Z" />
      <path d="M68 8c-4-5-9.5-5.4-12.6 0 3.1 5.4 8.6 5 12.6 0ZM72 8c4-5 9.5-5.4 12.6 0-3.1 5.4-8.6 5-12.6 0Z" opacity=".7" />
    </svg>
  );
}

/** A round lotus alpona: rings of petals and dots around a centre. */
export function AlponaFlower({ className = "" }: { className?: string }) {
  const turn = (n: number, i: number) => `rotate(${(360 / n) * i} 100 100)`;
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2">
      {Array.from({ length: 16 }, (_, i) => (
        <path key={`o${i}`} d="M100 6c15 15 15 30 0 40-15-10-15-25 0-40Z" transform={turn(16, i)} />
      ))}
      {Array.from({ length: 16 }, (_, i) => (
        <circle key={`d${i}`} cx="100" cy="48" r="2.6" fill="currentColor" stroke="none" transform={`rotate(${22.5 * i + 11.25} 100 100)`} />
      ))}
      <circle cx="100" cy="100" r="44" />
      {Array.from({ length: 8 }, (_, i) => (
        <path key={`p${i}`} d="M100 60c11 12 11 24 0 32-11-8-11-20 0-32Z" fill="currentColor" fillOpacity=".35" transform={turn(8, i)} />
      ))}
      <circle cx="100" cy="100" r="9" fill="currentColor" stroke="none" />
      <circle cx="100" cy="100" r="16" strokeDasharray="2 5" />
    </svg>
  );
}

/** A repeating band, like the border of a sari: waves, small flowers and dots. */
export function AlponaBorder({ className = "" }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width="100%" height="20" preserveAspectRatio="none">
      <defs>
        <pattern id="alpona-band" width="56" height="20" patternUnits="userSpaceOnUse">
          <path d="M0 10q7-8 14 0t14 0 14 0 14 0" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <g fill="currentColor">
            <path d="M14 3.5c2.6 2 2.6 4.6 0 6.5-2.6-1.9-2.6-4.5 0-6.5ZM14 16.5c2.6-2 2.6-4.6 0-6.5-2.6 1.9-2.6 4.5 0 6.5ZM7.5 10c2-2.6 4.6-2.6 6.5 0-1.9 2.6-4.5 2.6-6.5 0ZM20.5 10c-2-2.6-4.6-2.6-6.5 0 1.9 2.6 4.5 2.6 6.5 0Z" />
            <circle cx="42" cy="10" r="2" />
            <circle cx="35" cy="4" r="1" /><circle cx="49" cy="16" r="1" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="20" fill="url(#alpona-band)" />
    </svg>
  );
}

/** A section's heading with the alpona mark under it. */
export function SectionHeading({ id, children, as: H = "h2", className = "" }: { id?: string; children: React.ReactNode; as?: "h1" | "h2"; className?: string }) {
  return (
    <div className={className}>
      <H id={id} className={H === "h1" ? "text-3xl font-bold" : "text-2xl font-bold"}>{children}</H>
      <AlponaMark className="mt-2 h-3.5 w-28 text-[var(--site-main)]" />
    </div>
  );
}

/**
 * The empty sides of a wide screen (wider than the content, 96rem+): a big, very faint alpona on
 * each side, fixed while the page scrolls. Behind everything: the page's root makes a stacking
 * context (`isolate`), so the decoration shows only on the page's own white and is covered by the
 * slider, the coloured sections and the footer. Not on phones or laptops, not in print.
 */
export function SideAlpona() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 hidden overflow-hidden min-[96rem]:block print:hidden">
      <AlponaFlower className="absolute -left-44 top-[18%] size-[28rem] text-[var(--site-main)] opacity-[0.07]" />
      <AlponaFlower className="absolute -right-44 top-[58%] size-[28rem] text-[var(--site-main)] opacity-[0.07]" />
    </div>
  );
}
