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
export const PRIVATE_PATHS = ["/admin", "/portal", "/portal-off", "/super", "/login", "/forgot-password", "/change-password", "/admission/a/", "/r/", "/scan/", "/verify/", "/dev/", "/api/"] as const;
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
