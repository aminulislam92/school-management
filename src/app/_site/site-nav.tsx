// Under the top bar of every public page: the menu (only what there is to open; it stays at the
// top of the window while the page scrolls) and the headline
// strip — the latest public notices running from right to left, each opening its notice. The strip
// stops while the pointer, a finger or the keyboard is on it, and runs at half speed for visitors
// who asked their device for less motion (globals.css). Colours come from the school's theme.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { SiteNavData } from "@/server/school/website";
import { NavLink } from "./nav-link";
import { SiteSearch } from "./site-search";
import { SiteMenu, type MenuLink } from "./site-menu";

export type SiteNavKey = "home" | "notices" | "results" | "admission" | "teachers" | "committee" | "gallery" | "facilities" | "holidays";

/** `school`, `links`: for the phone menu's drawer (site-menu.tsx): its top, and the school's important links. */
export async function SiteNav({ nav, active, school, links }: { nav: SiteNavData; active?: SiteNavKey; school: { name: string; logo: string | null }; links: MenuLink[] }) {
  const t = await getTranslations("site.nav");
  const ts = await getTranslations("site");
  const items: { key: string; href: string; label: string }[] = [
    { key: "home", href: "/", label: t("home") },
    ...(nav.messages ? [{ key: "messages", href: "/#site-messages", label: t("messages") }] : []),
    { key: "notices", href: "/notices", label: t("notices") },
    ...(nav.results ? [{ key: "results", href: "/results", label: t("results") }] : []),
    ...(nav.admission ? [{ key: "admission", href: "/admission", label: t("admission") }] : []),
    ...(nav.committee ? [{ key: "committee", href: "/committee", label: t("committee") }] : []),
    ...(nav.teachers ? [{ key: "teachers", href: "/teachers", label: t("teachers") }] : []),
    ...(nav.facilities ? [{ key: "facilities", href: "/facilities", label: t("facilities") }] : []),
    ...(nav.gallery ? [{ key: "gallery", href: "/gallery", label: t("gallery") }] : []),
    ...(nav.holidays ? [{ key: "holidays", href: "/holidays", label: t("holidays") }] : []), // T27.4
    { key: "contact", href: "#site-contact", label: t("contact") },
  ];
  const link = (i: (typeof items)[number], extra: string) => (
    <NavLink key={i.key} href={i.href} current={i.key === active}
      className={`${extra} font-medium text-white/90 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white aria-[current=page]:bg-white/15 aria-[current=page]:text-white`}>
      {i.label}
    </NavLink>
  );

  return (
    <>
      {/* sticky: works because SiteHeader's pieces sit straight in the page's own column (site-frame.tsx) */}
      <div className="sticky top-0 z-40 shadow-[0_2px_8px_-4px_rgb(0_0_0/0.35)] print:hidden" id="site-nav">
      <nav aria-label={t("label")} className="bg-[var(--site-deep)]">
        {/* the search's bar opens under the whole menu (it is placed against the sticky wrapper above) */}
        <div className="mx-auto flex site-wide items-start px-4">
          <div className="hidden h-11 flex-1 items-stretch lg:flex">{items.map((i) => link(i, "flex items-center px-4 text-[0.95rem]"))}</div>
          <SiteMenu items={items} active={active} school={school} links={links}
            labels={{ menu: t("menu"), close: t("closeMenu"), drawer: t("label"), important: ts("side.right"), guardianLogin: ts("guardianLogin") }}>
            {/* without JavaScript: the menu opens under the bar, as before (a long one scrolls inside itself) */}
            <div className="-mx-4 flex max-h-[70vh] flex-col overflow-y-auto border-t border-white/15 pb-2">{items.map((i) => link(i, "px-4 py-2.5"))}</div>
          </SiteMenu>
          <SiteSearch />
        </div>
      </nav>
      </div>

      {nav.headlines.length > 0 && <div className="print:hidden"><Headlines items={nav.headlines} label={t("headlines")} newLabel={t("new")} /></div>}
    </>
  );
}

function Headlines({ items, label, newLabel }: { items: SiteNavData["headlines"]; label: string; newLabel: string }) {
  // about 14 characters a second, never faster than one round in 10 seconds. A round also crosses
  // the empty strip before the first notice comes in from the right edge: counted as ~80 characters.
  const seconds = Math.max(25, Math.round((items.reduce((n, i) => n + i.title.length + 8, 0) + 50) / 14));
  const row = () => (
    <ul className="flex shrink-0 items-center">
      {items.map((i) => (
        <li key={i.id} className="flex items-center whitespace-nowrap">
          <Link href={`/notices/${i.id}`}
            className="flex items-center gap-2 px-4 hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--site-main)]">
            {i.isNew && <NewSign label={newLabel} />}
            {i.title}
          </Link>
          <span className="size-1.5 rotate-45 bg-[var(--site-main)]/60" aria-hidden />
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label={label} className="border-b border-[#E2E6EA] bg-[var(--site-tint)]" id="site-headlines">
      {/* the notices run under the label to the strip's left end: the label sits on top of them */}
      <div className="relative flex h-10 items-stretch">
        <p className="relative z-10 flex shrink-0 items-center bg-[var(--site-main)] px-4 text-sm font-semibold text-white shadow-[4px_0_8px_-4px_rgb(0_0_0/0.3)]">{label}</p>
        <div className="site-ticker absolute inset-0 flex items-center overflow-hidden text-[0.95rem] text-[#17212B] [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]">
          <div className="site-ticker-track flex shrink-0" style={{ animationDuration: `${seconds}s`, "--ticker-seconds": `${seconds}s` } as React.CSSProperties}>
            {row()}
          </div>
        </div>
      </div>
    </section>
  );
}

/** The "new" sign on a notice under a week old: a small red sticker that pulses and glints (globals.css). */
export function NewSign({ label }: { label: string }) {
  return <span className="site-new">{label}</span>;
}
