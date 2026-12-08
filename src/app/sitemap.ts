// /sitemap.xml of each site (T19.2): a school's public pages, notices and admission circulars
// (src/server/school/sitemap.ts), on its own address; the main site: its home page.
import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getCurrentSchool } from "@/lib/tenant";
import { schoolSitemap } from "@/server/school/sitemap";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection(); // "published by now"
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  const school = await getCurrentSchool();
  if (!school) return [{ url: `${proto}://${host}/`, changeFrequency: "monthly", priority: 1 }];
  const origin = school.customDomain ? `https://${school.customDomain}` : `${proto}://${host}`;
  return schoolSitemap(school, origin, new Date());
}
