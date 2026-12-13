// The frame of a school's public pages (T6.8): a slim top bar (logo, name, language, login) with
// the menu and the headline strip under it (site-nav.tsx), the pop-up message of the visit (T20.2),
// and the footer (site-footer.tsx). Colours come from the school's theme (CSS variables set by the
// page), always on white: the public site doesn't follow dark mode.
import Link from "next/link";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { LogIn } from "lucide-react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { SitePopupMount } from "@/components/site/site-popup";
import { themeOf } from "@/lib/site-themes";
import { popupsForPage } from "@/server/school/site-popup";
import { siteNavNow } from "@/server/school/website";
import { sideColumns } from "@/server/school/side-columns";
import { resolveSide } from "@/server/school/side-links";
import { fileUrl } from "@/server/storage";
import { DemoBanner } from "@/components/demo/demo-banner";
import { SiteNav, type SiteNavKey } from "./site-nav";

export type SiteSchool = {
  nameBn: string; nameEn: string; logoUrl: string | null; phone: string | null; email: string | null;
  district: string | null; upazila: string | null; addressLine: string | null; eiin: string | null;
};

export const address = (s: SiteSchool) => [s.addressLine, s.upazila, s.district].filter(Boolean).join(", ");

export function themeStyle(theme: string | null | undefined): React.CSSProperties {
  const c = themeOf(theme);
  return { "--site-main": c.main, "--site-deep": c.deep, "--site-tint": c.tint } as React.CSSProperties;
}

export async function SiteHeader({ school, schoolId, active }: { school: SiteSchool; schoolId: number; active?: SiteNavKey }) {
  const t = await getTranslations("site");
  await connection(); // the notices that are out now
  const now = new Date();
  const [nav, popup, cols] = await Promise.all([siteNavNow(schoolId), popupsForPage(schoolId, active === "home", now), sideColumns(schoolId)]);
  const bn = (await getLocale()) === "bn";
  const logo = fileUrl(school.logoUrl);
  // the phone menu's "important links": the school's right side column (wide screens show it beside the page)
  const phoneLinks = cols.on
    ? resolveSide(cols.right, { ...nav, board: cols.board }).map((l) => ({ id: l.id, href: l.href, external: l.external, label: l.label ?? t(l.labelKey as Parameters<typeof t>[0]) }))
    : [];
  return (
    <>
      <DemoBanner />
      <header className="border-b border-[#E2E6EA] bg-white print:hidden">
        <div className="mx-auto flex h-16 site-wide items-center gap-3 px-4">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="size-10 shrink-0 object-contain" />
            ) : (
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--site-main)] text-lg font-bold text-white" aria-hidden>
                {[...(bn ? school.nameBn : school.nameEn)][0]}
              </span>
            )}
            <span className="truncate font-semibold text-[#17212B]">{bn ? school.nameBn : school.nameEn}</span>
          </Link>
          <div className="ml-auto flex items-center gap-1.5">
            <LocaleSwitcher />
            <Link href="/login" id="site-login" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--site-main)] px-3.5 text-sm font-medium text-white hover:bg-[var(--site-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)]">
              <LogIn className="size-4" />
              {t("login")}
            </Link>
          </div>
        </div>
      </header>
      <SiteNav nav={nav} active={active} school={{ name: bn ? school.nameBn : school.nameEn, logo }} links={phoneLinks} />
      {popup && <SitePopupMount key={popup.key} popups={popup.views} />}
    </>
  );
}

export { SiteFooter } from "./site-footer";
