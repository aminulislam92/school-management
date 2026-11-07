// The frame of a school's public pages (T6.8): a slim top bar (logo, name, language, login)
// and the footer (contact). Colours come from the school's theme (CSS variables set by the
// page), always on white: the public site doesn't follow dark mode.
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { LogIn, Mail, MapPin, Phone } from "lucide-react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { themeOf } from "@/lib/site-themes";
import { fileUrl } from "@/server/storage";

export type SiteSchool = {
  nameBn: string; nameEn: string; logoUrl: string | null; phone: string | null; email: string | null;
  district: string | null; upazila: string | null; addressLine: string | null; eiin: string | null;
};

export const address = (s: SiteSchool) => [s.addressLine, s.upazila, s.district].filter(Boolean).join(", ");

export function themeStyle(theme: string | null | undefined): React.CSSProperties {
  const c = themeOf(theme);
  return { "--site-main": c.main, "--site-deep": c.deep, "--site-tint": c.tint } as React.CSSProperties;
}

export async function SiteHeader({ school }: { school: SiteSchool }) {
  const t = await getTranslations("site");
  const bn = (await getLocale()) === "bn";
  const logo = fileUrl(school.logoUrl);
  return (
    <header className="border-b border-[#E2E6EA] bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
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
  );
}

export async function SiteFooter({ school }: { school: SiteSchool }) {
  const t = await getTranslations("site");
  const bn = (await getLocale()) === "bn";
  const where = address(school);
  return (
    <footer className="mt-auto bg-[var(--site-deep)] text-white/85">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-[1.4fr_1fr]">
        <div>
          <p className="text-lg font-semibold text-white">{bn ? school.nameBn : school.nameEn}</p>
          <p className="text-sm">{bn ? school.nameEn : school.nameBn}</p>
          {school.eiin && <p className="mt-2 text-sm">{t("eiin", { eiin: school.eiin })}</p>}
        </div>
        <ul className="space-y-2 text-sm" id="site-contact">
          {where && <li className="flex gap-2"><MapPin className="mt-0.5 size-4 shrink-0" />{where}</li>}
          {school.phone && <li className="flex gap-2"><Phone className="mt-0.5 size-4 shrink-0" /><a href={`tel:${school.phone}`} className="underline-offset-4 hover:underline">{school.phone}</a></li>}
          {school.email && <li className="flex gap-2"><Mail className="mt-0.5 size-4 shrink-0" /><a href={`mailto:${school.email}`} className="underline-offset-4 hover:underline">{school.email}</a></li>}
          <li className="pt-2"><Link href="/login/otp" className="underline underline-offset-4">{t("guardianLogin")}</Link></li>
        </ul>
      </div>
    </footer>
  );
}
