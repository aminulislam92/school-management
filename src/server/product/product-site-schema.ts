// The product website on the main domain (edu.diverceit.com), without a database: the price
// sums, the super admin's settings form, and the "free demo" request form. Used by the page, the
// server actions and the tests. No server-only imports: the price calculator runs in the browser.
import { z } from "zod";
import { normalizeBdPhone, toEnglishDigits } from "@/lib/bangla";

export const PRODUCT_SITE_DEFAULT = { pricePerStudent: 5, yearFreeMonths: 0, salesPhone: "01740855599" as string | null, salesEmail: "info@diverceit.net" as string | null };
export type ProductSite = typeof PRODUCT_SITE_DEFAULT;
export type ProductSiteField = "pricePerStudent" | "yearFreeMonths" | "salesPhone" | "salesEmail";

/** The calculator's range, and how far a school's count may go in the demo form. */
export const STUDENTS_MIN = 50;
export const STUDENTS_MAX = 3000;
export const PRICE_MAX = 100;
export const FREE_MONTHS_MAX = 6;

/** What a school with `students` pays: a month, and a year (less the free months). Whole taka. */
export function planPrice(students: number, s: Pick<ProductSite, "pricePerStudent" | "yearFreeMonths">) {
  const n = Math.max(0, Math.round(students));
  const month = n * s.pricePerStudent;
  return { month, year: month * (12 - s.yearFreeMonths) };
}

const whole = (raw: string | null) => {
  const v = toEnglishDigits(raw ?? "").trim();
  return /^\d{1,4}$/.test(v) ? Number(v) : null;
};

/** The super admin's form → the setting. Phone: a Bangladeshi mobile or empty; email: plain or empty. */
export function parseProductSite(get: (k: ProductSiteField) => string | null): { ok: true; value: ProductSite } | { ok: false; error: ProductSiteField } {
  const price = whole(get("pricePerStudent"));
  if (price === null || price < 1 || price > PRICE_MAX) return { ok: false, error: "pricePerStudent" };
  const free = whole(get("yearFreeMonths"));
  if (free === null || free > FREE_MONTHS_MAX) return { ok: false, error: "yearFreeMonths" };
  const rawPhone = (get("salesPhone") ?? "").trim();
  const phone = rawPhone ? normalizeBdPhone(rawPhone) : null;
  if (rawPhone && !phone) return { ok: false, error: "salesPhone" };
  const email = (get("salesEmail") ?? "").trim().toLowerCase();
  if (email && (email.length > 120 || !z.email().safeParse(email).success)) return { ok: false, error: "salesEmail" };
  return { ok: true, value: { pricePerStudent: price, yearFreeMonths: free, salesPhone: phone, salesEmail: email || null } };
}

/** "01740855599" → "8801740855599", for a wa.me link. */
export const whatsappNumber = (phone: string) => `88${phone.replace(/^\+?88/, "")}`;

// ── The "free demo" request ────────────────────────────────────────────

/** Requests one address may send in an hour (a school sends one; more is a script). */
export const DEMO_REQUESTS_PER_IP_HOUR = 5;
export const DEMO_STATUSES = ["NEW", "CONTACTED", "DEMO_DONE", "WON", "LOST"] as const;
export type DemoStatus = (typeof DEMO_STATUSES)[number];

const text = (min: number, max: number) => z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().min(min, { message: "required" }).max(max, { message: "long" }).refine((s) => !/[<>]/.test(s), { message: "invalid" }));
const optional = (max: number) => z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().max(max, { message: "long" }).refine((s) => !/[<>]/.test(s), { message: "invalid" })).transform((s) => s || null);

export const DemoRequestInput = z.object({
  name: text(2, 100),
  school: text(3, 150),
  district: optional(60),
  students: z.string().transform((s, ctx) => {
    const v = toEnglishDigits(s).trim();
    if (!v) return null;
    if (!/^\d{1,5}$/.test(v) || Number(v) < 1 || Number(v) > 20000) {
      ctx.addIssue({ code: "custom", message: "invalid" });
      return z.NEVER;
    }
    return Number(v);
  }),
  phone: z.string().transform((s, ctx) => {
    const p = normalizeBdPhone(s);
    if (!p) {
      ctx.addIssue({ code: "custom", message: "phone" });
      return z.NEVER;
    }
    return p;
  }),
  message: optional(500),
});
export type DemoRequestInput = z.infer<typeof DemoRequestInput>;
export type DemoRequestField = keyof DemoRequestInput;
