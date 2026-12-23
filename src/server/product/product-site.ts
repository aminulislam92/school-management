// The product website's settings (price per student, yearly free months, contact, the offer pop-up), kept on
// PlatformSetting and set by the super admin on /super/settings. Read for each visit, kept for a
// minute; saving forgets the kept one. Plus the demo school's address for the "try it" buttons.
// A system setting: plain `db`. Logged.
import "server-only";
import { db } from "@/lib/db";
import { dateOnly, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import { PRODUCT_SITE_DEFAULT, type ProductSite } from "./product-site-schema";

const select = { pricePerStudent: true, yearFreeMonths: true, salesPhone: true, salesEmail: true, offerOn: true, offerTitle: true, offerBody: true, offerEndsAt: true } as const;

/** The setting as saved (no row yet: the defaults). The offer's last day as YYYY-MM-DD. */
export async function productSiteSetting(): Promise<ProductSite> {
  const row = await db.platformSetting.findUnique({ where: { id: 1 }, select });
  return row ? { ...row, offerEndsAt: row.offerEndsAt ? ymdOf(row.offerEndsAt) : null } : PRODUCT_SITE_DEFAULT;
}

let kept: { value: ProductSite; until: number } | null = null;

/** What the website shows. Never throws: the page still shows, with the defaults. */
export async function getProductSite(now = Date.now()): Promise<ProductSite> {
  if (kept && kept.until > now) return kept.value;
  try {
    const value = await productSiteSetting();
    kept = { value, until: now + 60_000 };
    return value;
  } catch {
    return PRODUCT_SITE_DEFAULT;
  }
}

export async function saveProductSite(value: ProductSite, actorId: number) {
  const before = await productSiteSetting();
  await db.$transaction(async (tx) => {
    const data = { ...value, offerEndsAt: value.offerEndsAt ? dateOnly(value.offerEndsAt) : null };
    await tx.platformSetting.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
    await audit(tx, { schoolId: null, userId: actorId, action: "UPDATE", entity: "PlatformSetting", entityId: 1, before, after: value });
  });
  kept = null;
}

/**
 * Where the website's "try it" buttons go: the first ACTIVE demo school, on its own domain if it
 * has one, else its subdomain of the main domain. Null when there is no demo school.
 */
export async function demoSchoolUrl(): Promise<string | null> {
  try {
    const s = await db.school.findFirst({ where: { isDemo: true, status: "ACTIVE" }, orderBy: { id: "asc" }, select: { code: true, customDomain: true } });
    if (!s) return null;
    if (s.customDomain) return `https://${s.customDomain}`;
    const root = (process.env.ROOT_DOMAIN ?? "localhost").replace(/:\d+$/, "");
    const local = root === "localhost" || root.endsWith(".localhost");
    return local ? `http://${s.code}.${root}:${process.env.PORT ?? "3000"}` : `https://${s.code}.${root}`;
  } catch {
    return null;
  }
}
