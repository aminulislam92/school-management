// Search-engine text rules (T19.1), no database: a description clipped for Google (about 160
// characters, at a word), the robots line for private pages. Shared by the pages and the tests.
import type { Metadata } from "next";

export const DESCRIPTION_MAX = 160;

/** One line of plain text, at most `max` characters, cut at a word with "…"; empty → null. */
export function clip(text: string | null | undefined, max = DESCRIPTION_MAX): string | null {
  const s = (text ?? "").replace(/\s+/g, " ").trim();
  if (!s) return null;
  if ([...s].length <= max) return s;
  const cut = [...s].slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:।\-–—]+$/u, "")}…`;
}

/** Pages search engines must not list (logins, panels, private links). */
export const NO_INDEX: Metadata = { robots: { index: false, follow: false } };

/** What no search engine should open on any site: panels, logins, private links, the API (but the public pictures and icons). */
export const PRIVATE_PATHS = ["/admin", "/portal", "/portal-off", "/super", "/login", "/forgot-password", "/change-password", "/admission/a/", "/f/", "/r/", "/scan/", "/verify/", "/dev/", "/api/"] as const;
export const PUBLIC_API = ["/api/files/", "/api/og-image", "/api/favicon"] as const;

/**
 * robots.txt for a site (T19.2): a school that is open — everything but the private paths, and
 * where its sitemap is; a school that is closed or unknown — nothing; the main site — like a school.
 */
export function robotsRules(kind: "open" | "closed", origin: string | null) {
  if (kind === "closed" || !origin) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: ["/", ...PUBLIC_API], disallow: [...PRIVATE_PATHS] }],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}

export type SchoolFacts = {
  nameBn: string; nameEn: string; origin: string; logo: string | null; phone: string | null; email: string | null;
  addressLine: string | null; upazila: string | null; district: string | null; eiin: string | null;
  foundedYear: number | null; about: string | null; links: (string | null)[];
};

/**
 * What Google reads about the school (T19.3, schema.org "School" as JSON-LD): names, address,
 * contacts, logo, founding year, EIIN, its Facebook / YouTube pages. Empty facts are left out.
 */
export function schoolJsonLd(f: SchoolFacts): Record<string, unknown> {
  const drop = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)));
  const address = drop({ "@type": "PostalAddress", streetAddress: f.addressLine, addressLocality: f.upazila, addressRegion: f.district, addressCountry: "BD" });
  return drop({
    "@context": "https://schema.org",
    "@type": "School",
    "@id": `${f.origin}/#school`,
    name: f.nameBn,
    alternateName: f.nameEn !== f.nameBn ? f.nameEn : null,
    url: `${f.origin}/`,
    logo: f.logo ? new URL(f.logo, f.origin).href : null,
    image: `${f.origin}/api/og-image`,
    description: clip(f.about),
    telephone: f.phone,
    email: f.email,
    address: Object.keys(address).length > 2 ? address : null,
    foundingDate: f.foundedYear ? String(f.foundedYear) : null,
    identifier: f.eiin ? { "@type": "PropertyValue", propertyID: "EIIN", value: f.eiin } : null,
    sameAs: f.links.filter((l): l is string => !!l && /^https?:\/\//i.test(l)),
  });
}

/** JSON for a <script> tag: "<" escaped so text a school typed can never close the tag. */
export const jsonLdText = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
