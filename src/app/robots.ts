// /robots.txt of each site (T19.2): what search engines may open. A school that is open: its
// public pages and pictures, never a panel, a login or a private link, and where its sitemap is
// (on its own domain when it has one). A closed or unknown school: nothing. The main site: the same
// rules on its own address. The proxy gives this request the site's headers (src/proxy.ts).
import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getCurrentSchool, getTenantHost } from "@/lib/tenant";
import { robotsRules } from "@/server/school/seo-text";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const tenant = await getTenantHost();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  if (tenant.kind === "root") return robotsRules("open", host ? `${proto}://${host}` : null);
  const school = await getCurrentSchool();
  if (!school || school.status !== "ACTIVE") return robotsRules("closed", null);
  return robotsRules("open", school.customDomain ? `https://${school.customDomain}` : `${proto}://${host}`);
}
