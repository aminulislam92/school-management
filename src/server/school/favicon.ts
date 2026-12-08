// The browser-tab icon of each site (favicon): a school's own logo, made square on a clear
// background; a school without a logo (or the main site) gets a plain book on its website colour.
// Drawn here, with no font (a server may have none), as PNG at the asked size.
import "server-only";
import sharp from "sharp";
import { db } from "@/lib/db";
import { themeOf } from "@/lib/site-themes";
import { getFileStore } from "@/server/storage";

/** The sizes a page asks for (tab, high-DPI tab, phones' home screen, install icons). */
export const FAVICON_SIZES = [16, 32, 48, 64, 180, 192, 512] as const;
export type FaviconSize = (typeof FAVICON_SIZES)[number];
export const faviconSize = (raw: string | null): FaviconSize => {
  const n = Number(raw);
  return (FAVICON_SIZES as readonly number[]).includes(n) ? (n as FaviconSize) : 48;
};

/** A rounded square in the colour with an open book: the icon when there is no logo. */
export function plainIcon(colour: string, size: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
    <rect width="64" height="64" rx="14" fill="${colour}"/>
    <path d="M32 20c-5-3.5-11-4.5-18-4v30c7-.5 13 .5 18 4 5-3.5 11-4.5 18-4V16c-7-.5-13 .5-18 4z" fill="#fff"/>
    <path d="M32 20v30" stroke="${colour}" stroke-width="2.5"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** The school's logo made square (contain, clear corners), or null when it can't be read. */
export async function logoIcon(logoKey: string, size: number) {
  const body = await getFileStore().get(logoKey).catch(() => null);
  if (!body) return null;
  return sharp(body)
    .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
    .catch(() => null);
}

/** This site's icon: the logo, else the book on the school's website colour (the main site: green). */
export async function siteIcon(school: { id: number; logoUrl: string | null } | null, size: number) {
  if (school?.logoUrl) {
    const logo = await logoIcon(school.logoUrl, size);
    if (logo) return logo;
  }
  const theme = school ? (await db.schoolWebsite.findUnique({ where: { schoolId: school.id }, select: { theme: true } }))?.theme : null;
  return plainIcon(themeOf(theme).main, size);
}
