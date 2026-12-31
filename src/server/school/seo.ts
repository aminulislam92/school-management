// Search engines and link previews for each school's website (T19.1): every public page gets its
// own title ("নোটিশ | <school>"), a description from what the school wrote (the one-line intro,
// the about text) or a sensible default, the address Google should keep (the school's own domain
// when it has one), and the picture a shared link shows (/api/og-image). Nothing to set: it all
// comes from the school's profile and website settings. A school that is not ACTIVE is not listed.
import "server-only";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { cache } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { forSchool } from "@/server/db/school-db";
import { getCurrentSchool } from "@/lib/tenant";
import { clip } from "./seo-text";

/** The school, its website's words and this site's address, once per request. */
export const schoolSeo = cache(async () => {
  const school = await getCurrentSchool();
  if (!school) return null;
  const [site, extra, h] = await Promise.all([
    forSchool(school.id).schoolWebsite.findFirst({ select: { tagline: true, about: true, googleVerification: true } }),
    forSchool(school.id).school.findFirst({ select: { upazila: true, district: true } }),
    headers(),
  ]);
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  // The school's own domain is the one to keep (the subdomain shows the same pages).
  const origin = school.customDomain ? `https://${school.customDomain}` : `${proto}://${host}`;
  return { school, site, place: [extra?.upazila, extra?.district].filter(Boolean).join(", "), origin };
});

type PageMeta = {
  /** The page's own name ("নোটিশ"); none on the home page (the school's name alone). */
  title?: string | null;
  /** What this page is about; none → a line for the kind of page, else the school's intro, else a default. */
  description?: string | null;
  /** A list page: its own line ("all the notices of <school>") so pages don't share one description. */
  about?: "notices" | "teachers" | "gallery" | "committee" | "facilities" | "admission" | "holidays";
  /** The page's address on this site ("/notices", "/notices/12"). */
  path: string;
};

/** A public page's metadata on a school's site; the main site gets nothing here (its own defaults). */
export async function siteMetadata(page: PageMeta): Promise<Metadata> {
  const s = await schoolSeo();
  if (!s) return {};
  const bn = (await getLocale()) === "bn";
  const t = await getTranslations("seo");
  const name = bn ? s.school.nameBn : s.school.nameEn;
  const title = page.title ? `${page.title} | ${name}` : name;
  const description =
    clip(page.description) ??
    (page.about ? clip(t(`pages.${page.about}`, { name })) : null) ??
    clip([s.site?.tagline, s.site?.about].filter(Boolean).join(" — ")) ??
    clip(s.place ? t("fallbackPlace", { name, place: s.place }) : t("fallback", { name }))!;
  const image = { url: "/api/og-image", width: 1200, height: 630, alt: name };
  return {
    metadataBase: new URL(s.origin),
    title: { absolute: title },
    description,
    applicationName: name,
    alternates: { canonical: page.path },
    openGraph: { type: "website", siteName: name, title, description, url: page.path, locale: bn ? "bn_BD" : "en_US", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
    robots: s.school.status === "ACTIVE" ? { index: true, follow: true } : { index: false, follow: false },
    // a school on its own domain proves it to Search Console with this tag (T19.7)
    ...(page.path === "/" && s.site?.googleVerification ? { verification: { google: s.site.googleVerification } } : {}),
  };
}
