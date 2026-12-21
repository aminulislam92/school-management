"use server";

// The product website's form actions: a visitor's "free demo" request (no login; main site only),
// and the super admin's settings and lead follow-up.
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { getTenantHost } from "@/lib/tenant";
import { createDemoRequest, updateDemoRequest } from "./demo-requests";
import { saveProductSite } from "./product-site";
import { DEMO_STATUSES, DemoRequestInput, parseProductSite, type DemoRequestField, type DemoStatus, type ProductSiteField } from "./product-site-schema";

async function clientIp(): Promise<string | null> {
  const h = await headers();
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").at(-1) ?? "").trim();
  return ip ? ip.slice(0, 45) : null;
}

const FIELDS = ["name", "school", "district", "students", "phone", "message"] as const;
export type DemoRequestState = {
  done?: boolean;
  error?: "tooMany" | "fields" | "busy";
  errors?: Partial<Record<DemoRequestField, string>>;
  values?: Record<(typeof FIELDS)[number], string>;
  at?: number;
};

export async function requestDemoAction(_prev: DemoRequestState, formData: FormData): Promise<DemoRequestState> {
  const values = Object.fromEntries(FIELDS.map((k) => [k, String(formData.get(k) ?? "")])) as Record<(typeof FIELDS)[number], string>;
  // a box people don't see: only a script fills it; it is told "done" and nothing is saved
  if (String(formData.get("website") ?? "").trim()) return { done: true, at: Date.now() };
  if ((await getTenantHost()).kind !== "root") return { error: "busy", values, at: Date.now() };
  const p = DemoRequestInput.safeParse(values);
  if (!p.success) {
    const errors: DemoRequestState["errors"] = {};
    for (const i of p.error.issues) errors[i.path[0] as DemoRequestField] ??= i.message;
    return { error: "fields", errors, values, at: Date.now() };
  }
  try {
    const r = await createDemoRequest(p.data, await clientIp());
    if (!r.ok) return { error: r.error, values, at: Date.now() };
  } catch {
    return { error: "busy", values, at: Date.now() };
  }
  return { done: true, at: Date.now() };
}

export type ProductSiteState = { error?: ProductSiteField; done?: boolean; values?: Record<ProductSiteField, string>; at?: number };

/** The website's price per student, yearly free months and contact (/super/settings). */
export async function saveProductSiteAction(_prev: ProductSiteState, formData: FormData): Promise<ProductSiteState> {
  const user = await assertPermission("super.manage");
  const get = (k: ProductSiteField) => (formData.get(k) as string | null) ?? null;
  const values = {
    pricePerStudent: get("pricePerStudent") ?? "", yearFreeMonths: get("yearFreeMonths") ?? "", salesPhone: get("salesPhone") ?? "", salesEmail: get("salesEmail") ?? "",
    offerOn: get("offerOn") ?? "", offerTitle: get("offerTitle") ?? "", offerBody: get("offerBody") ?? "", offerEndsAt: get("offerEndsAt") ?? "",
  };
  const r = parseProductSite(get);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  await saveProductSite(r.value, user.id);
  revalidatePath("/super/settings");
  revalidatePath("/");
  return { done: true, at: Date.now() };
}

export type LeadState = { done?: boolean; error?: "notFound" | "note"; at?: number };

/** One lead's follow-up: where it stands and a note. */
export async function updateLeadAction(_prev: LeadState, formData: FormData): Promise<LeadState> {
  const user = await assertPermission("super.manage");
  const id = Number(formData.get("leadId"));
  const status = String(formData.get("status")) as DemoStatus;
  const note = String(formData.get("note") ?? "").replace(/\s+/g, " ").trim();
  if (!Number.isInteger(id) || id <= 0 || !DEMO_STATUSES.includes(status)) return { error: "notFound", at: Date.now() };
  if (note.length > 500 || /[<>]/.test(note)) return { error: "note", at: Date.now() };
  if (!(await updateDemoRequest(id, status, note || null, user.id))) return { error: "notFound", at: Date.now() };
  revalidatePath("/super/leads");
  return { done: true, at: Date.now() };
}
