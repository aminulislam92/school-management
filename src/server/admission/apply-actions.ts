"use server";

// The parents' side of online admission (T6.9), on the school's website, without logging in.
// These are open actions (listed in auth/write-guard.test.ts): the checks that matter here
// are in the service — the school takes applications (plan, not view-only, not suspended),
// the circular is open, one child once, and the limits per address and phone.
import { headers } from "next/headers";
import { normalizeBdPhone } from "@/lib/bangla";
import { requireSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { APPLICATION_KEYS, EXTRA_KEYS, isBot, parseApplicationForm, rawExtras } from "./admission-schema";
import { findApplication, submitApplication } from "./applications";

// Success returns the token and the form opens the copy itself: a redirect() from an action
// renders the next page through an internal request to the plain host, which isn't the
// school's site (src/proxy.ts), so a public page would come back "not found".
export type ApplyState = { errors?: Record<string, string>; error?: string; values?: Record<string, string>; token?: string; at?: number };
export type FindState = { error?: "notFound" | "required"; values?: Record<string, string>; token?: string; at?: number };

/**
 * The visitor's address as the web server in front of the app saw it: X-Real-IP, else the last
 * entry of X-Forwarded-For (the earlier entries are whatever the browser sent, so not trusted).
 */
async function clientIp(): Promise<string | null> {
  const h = await headers();
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").at(-1) ?? "").trim();
  return ip ? ip.slice(0, 45) : null;
}

/** Bound with the circular id. Success opens the parent's own copy. */
export async function applyAction(circularId: number, _prev: ApplyState, formData: FormData): Promise<ApplyState> {
  const school = await requireSchool();
  const values = Object.fromEntries([...APPLICATION_KEYS, ...EXTRA_KEYS].map((k) => [k, String(formData.get(k) ?? "")]));
  const now = new Date();
  if (isBot(formData)) return { error: "closed", values, at: Date.now() }; // say nothing useful to a bot
  const p = parseApplicationForm(formData, now);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await submitApplication(forSchool(school.id), school.id, circularId, p.data, rawExtras(formData), await clientIp(), now);
  if (!r.ok) return { error: r.error, errors: r.errors, values, at: Date.now() };
  return { token: r.token, values, at: Date.now() };
}

/** "Find my application" by its number and the phone given in it. */
export async function findApplicationAction(_prev: FindState, formData: FormData): Promise<FindState> {
  const school = await requireSchool();
  const values = { appNo: String(formData.get("appNo") ?? ""), phone: String(formData.get("phone") ?? "") };
  const phone = normalizeBdPhone(values.phone);
  if (!values.appNo.trim() || !phone) return { error: "required", values, at: Date.now() };
  const token = await findApplication(forSchool(school.id), values.appNo, phone);
  if (!token) return { error: "notFound", values, at: Date.now() };
  return { token, values, at: Date.now() };
}
