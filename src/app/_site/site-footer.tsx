// The footer of a school's public pages: who the school is (and its Facebook / YouTube), useful
// government links with its own education board, how to reach it (address, phone, email, office
// hours), its place on a map; then the copyright and the platform's credit line ("Designed &
// Developed by Diverce IT", the name a followed link), which the super admin sets or switches off
// (/super/settings) and a school can't remove.
// A column with nothing in it isn't shown. The map loads only when it is scrolled to.
import Link from "next/link";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { Clock, ExternalLink, Mail, MapPin, Phone } from "lucide-react";
import { siteFooter } from "@/server/school/website";
import { mapEmbedUrl, mapOpenUrl, usefulLinks } from "@/server/school/site-links";
import { AlponaBorder } from "./alpona";
import { address, type SiteSchool } from "./site-chrome";

export async function SiteFooter({ school, schoolId }: { school: SiteSchool; schoolId: number }) {
  const t = await getTranslations("site");
  const bn = (await getLocale()) === "bn";
  await connection(); // this year, for the copyright
  const f = await siteFooter(schoolId);
  const name = bn ? school.nameBn : school.nameEn;
  const where = address(school);
  const links = usefulLinks(f.board);
  const heading = "mb-4 text-base font-semibold text-white";
  const social = [
    f.facebookUrl && { key: "facebook", href: f.facebookUrl, icon: <FacebookIcon /> },
    f.youtubeUrl && { key: "youtube", href: f.youtubeUrl, icon: <YoutubeIcon /> },
  ].filter((x): x is { key: string; href: string; icon: React.ReactElement } => !!x);

  return (
    <footer className="mt-auto bg-[var(--site-deep)] text-[0.95rem] text-white/80">
      <div className="bg-[var(--site-main)] py-1.5 text-white/35"><AlponaBorder className="block" /></div>
      <div className={`mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 ${f.mapQuery ? "lg:grid-cols-[1.25fr_1fr_1.15fr_1.2fr]" : "lg:grid-cols-[1.4fr_1fr_1.2fr]"}`}>
        <div>
          <p className="text-lg font-semibold leading-snug text-white">{name}</p>
          <p className="text-sm">{bn ? school.nameEn : school.nameBn}</p>
          {school.eiin && <p className="mt-2 text-sm">{t("eiin", { eiin: school.eiin })}</p>}
          {f.tagline && <p className="mt-4 max-w-[36ch] leading-relaxed">{f.tagline}</p>}
          {social.length > 0 && (
            <ul className="mt-5 flex gap-2" aria-label={t("social", { school: name })}>
              {social.map((s) => (
                <li key={s.key}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer" aria-label={t(s.key as "facebook")} title={t(s.key as "facebook")} id={`site-${s.key}`}
                    className="grid size-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white hover:text-[var(--site-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                    {s.icon}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <nav aria-labelledby="site-links-title">
          <h2 id="site-links-title" className={heading}>{t("links")}</h2>
          <ul className="space-y-2.5" id="site-links">
            {links.map((l) => (
              <li key={l.key}>
                <a href={l.href} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:text-white hover:underline">
                  {l.board ? t(`boardSite.${l.board}`) : t(`link.${l.key as "dshe"}`)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h2 className={heading}>{t("contactTitle")}</h2>
          <ul className="scroll-mt-20 space-y-3" id="site-contact">
            {where && <li className="flex gap-2.5"><MapPin className="mt-1 size-4 shrink-0" aria-hidden />{where}</li>}
            {school.phone && <li className="flex gap-2.5"><Phone className="mt-1 size-4 shrink-0" aria-hidden /><a href={`tel:${school.phone}`} className="underline-offset-4 hover:text-white hover:underline">{school.phone}</a></li>}
            {school.email && <li className="flex gap-2.5"><Mail className="mt-1 size-4 shrink-0" aria-hidden /><a href={`mailto:${school.email}`} className="break-all underline-offset-4 hover:text-white hover:underline">{school.email}</a></li>}
            {f.officeHours && <li className="flex gap-2.5"><Clock className="mt-1 size-4 shrink-0" aria-hidden />{f.officeHours}</li>}
            <li className="pt-1"><Link href="/login/otp" className="text-white underline underline-offset-4">{t("guardianLogin")}</Link></li>
          </ul>
        </div>

        {f.mapQuery && (
          <div>
            <h2 className={heading}>{t("mapTitle")}</h2>
            <iframe src={mapEmbedUrl(f.mapQuery)} title={t("mapFrame", { school: name })} loading="lazy" referrerPolicy="no-referrer-when-downgrade"
              className="aspect-[4/3] w-full border-0 bg-white/10" id="site-map" />
            <a href={mapOpenUrl(f.mapQuery)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm underline-offset-4 hover:text-white hover:underline">
              {t("openMap")}<ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
        )}
      </div>

      <div className="bg-black/25">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>{t("copyright", { year: new Date().getFullYear(), school: name })}</p>
          {f.credit && (
            <p id="site-credit">
              {f.credit.text ? `${f.credit.text} ` : ""}
              {f.credit.url ? <a href={f.credit.url} target="_blank" rel="noopener" className="font-medium text-white underline-offset-4 hover:underline">{f.credit.name}</a> : <span className="font-medium text-white">{f.credit.name}</span>}
            </p>
          )}
        </div>
      </div>
    </footer>
  );
}

// The two sites' own marks, drawn here (the icon library carries no brand logos).
function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
      <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8v3h2.6V21h2.9Z" />
    </svg>
  );
}
function YoutubeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
      <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8ZM10 15V9l5.2 3L10 15Z" />
    </svg>
  );
}
