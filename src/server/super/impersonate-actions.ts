"use server";

// Entering a school as the super admin (T6.17): start (main site, super.manage) and leave (the
// school's site: open, like logging out — it only ends the caller's own visit, checked by the cookie).
import { headers } from "next/headers";
import { getTenantHost } from "@/lib/tenant";
import { assertPermission, deleteSession, getSession } from "@/server/auth/dal";
import { endImpersonation, startImpersonation } from "./impersonate";

const proto = (h: Headers) => h.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");

export type StartImpersonationState = { url?: string; error?: "notFound" | "notActive" | "noAdmin"; at?: number };

/** The school site's address with the one-time token (the page opens it in a new tab). */
export async function startImpersonationAction(schoolId: number): Promise<StartImpersonationState> {
  const user = await assertPermission("super.manage");
  const r = await startImpersonation(user.id, Number.isInteger(schoolId) ? schoolId : 0);
  if (!r.ok) return { error: r.error, at: Date.now() };
  const h = await headers();
  const host = (h.get("host") ?? "localhost:3000").replace(/^www\./, "");
  const site = r.customDomain ? `https://${r.customDomain}` : `${proto(h)}://${r.code}.${host}`;
  return { url: `${site}/api/impersonate?t=${encodeURIComponent(r.token)}`, at: Date.now() };
}

/** "Leave": the visit ends, this browser is logged out of the school; back to the school's page on the main site. */
export async function leaveImpersonationAction(): Promise<{ url: string | null }> {
  const session = await getSession();
  if (!session?.imp) return { url: null };
  await endImpersonation(session.imp.log);
  await deleteSession();
  const h = await headers();
  const host = h.get("host") ?? "";
  // demo.localhost:3000 → localhost:3000; a school's own domain → the platform's ROOT_DOMAIN
  const root = (await getTenantHost()).kind === "subdomain" ? host.replace(/^[^.]+\./, "") : (process.env.ROOT_DOMAIN ?? host);
  return { url: `${proto(h)}://${root}/super/schools/${session.sch}` };
}
