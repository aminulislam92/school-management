// The "important links" columns on a school's public pages (rules: src/server/school/side-links.ts):
// quick links to the site's own pages on the left, government education sites on the right — each
// as the school arranged it. Only on screens 1760px (110rem) and wider, where there is room beside
// the content (82.5rem): narrower screens have the same links in the menu and the footer.
// The layer covers the page between the menu and the footer (its parent is `relative`); each column
// runs down the whole of it, and the card inside sticks under the menu while the page scrolls —
// and goes up with the page when the footer comes, instead of covering it. White cards with a
// shadow, as they float over the coloured, full-width sections. Not in print.
import { ChevronRight, ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { siteNavNow } from "@/server/school/website";
import { sideColumns } from "@/server/school/side-columns";
import { resolveSide, type SideLink } from "@/server/school/side-links";

// as wide as the room beside the content allows (2rem kept free), never more than 16rem
const WIDTH = "min(16rem, calc((100% - 82.5rem) / 2 - 2rem))";

export async function SideLinks({ schoolId }: { schoolId: number }) {
  const [nav, cols] = await Promise.all([siteNavNow(schoolId), sideColumns(schoolId)]);
  if (!cols.on) return null;
  const ctx = { ...nav, board: cols.board };
  const left = resolveSide(cols.left, ctx);
  const right = resolveSide(cols.right, ctx);
  if (!left.length && !right.length) return null;
  const t = await getTranslations("site");
  const label = (l: SideLink) => l.label ?? t(l.labelKey as Parameters<typeof t>[0]);

  const column = (side: "left" | "right", links: SideLink[]) => (
    <div className={`absolute inset-y-0 py-6 ${side === "left" ? "left-4" : "right-4"}`} style={{ width: WIDTH }}>
      <nav aria-labelledby={`site-side-${side}`} id={`site-side-${side}-links`}
        className="pointer-events-auto sticky top-[3.75rem] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-lg border border-[#E2E6EA] bg-white shadow-[0_10px_30px_-12px_rgba(0,0,0,0.3)]">
        <h2 id={`site-side-${side}`} className="bg-[var(--site-main)] px-4 py-2.5 text-[0.95rem] font-semibold text-white">{t(side === "left" ? "side.left" : "side.right")}</h2>
        <ul className="divide-y divide-[#EEF1F4] py-1">
          {links.map((l) => (
            <li key={l.id}>
              <a href={l.href} {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="group flex items-start gap-1.5 px-3 py-2.5 text-[0.95rem] leading-snug text-[#17212B] hover:bg-[var(--site-tint)] hover:text-[var(--site-deep)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--site-main)]">
                <ChevronRight className="mt-0.5 size-4 shrink-0 text-[var(--site-main)] transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
                <span className="min-w-0 flex-1 break-words">{label(l)}</span>
                {l.external && (
                  <>
                    <ExternalLink className="mt-1 size-3.5 shrink-0 text-[#8A96A3]" aria-hidden />
                    <span className="sr-only">{t("side.newTab")}</span>
                  </>
                )}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );

  return (
    <div className="pointer-events-none absolute inset-0 z-30 hidden min-[110rem]:block print:hidden">
      {left.length > 0 && column("left", left)}
      {right.length > 0 && column("right", right)}
    </div>
  );
}
