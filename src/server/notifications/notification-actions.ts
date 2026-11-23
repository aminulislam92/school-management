"use server";

// One's own notifications (T14.2, T14.6): marking them read, and which groups one gets. Open in
// view-only mode like one's own password or the language (listed in write-guard.test.ts): they
// only touch the person's own rows.
import { revalidatePath } from "next/cache";
import type { Role } from "@prisma/client";
import { getSchoolDb } from "@/lib/tenant";
import { requireUser } from "@/server/auth/dal";
import { PORTAL_ROLES, STAFF_ROLES } from "@/server/auth/permissions";
import { nextOff, PORTAL_GROUPS, STAFF_GROUPS } from "./notification-kinds";
import { markRead } from "./notify";

/** One (on click), or all. */
export async function markNotificationsReadAction(ids: number[] | "all"): Promise<{ ok: true; changed: number }> {
  const user = await requireUser();
  const { sdb } = await getSchoolDb();
  const clean = ids === "all" ? "all" : ids.filter((id) => Number.isInteger(id) && id > 0).slice(0, 100);
  const changed = await markRead(sdb, user.id, clean);
  if (changed) {
    revalidatePath("/admin/notifications");
    revalidatePath("/portal/notifications");
  }
  return { ok: true, changed };
}

export type NotificationPrefsState = { ok?: boolean; error?: "panel"; at?: number };

/**
 * Which groups this person gets (T14.6): the ticked groups of the page's panel stay on, the
 * others go off; the other panel's choices are kept. Only future notifications change.
 */
export async function saveNotificationPrefsAction(_prev: NotificationPrefsState, formData: FormData): Promise<NotificationPrefsState> {
  const user = await requireUser();
  const panel = formData.get("panel") === "portal" ? "portal" : "staff";
  const roles: readonly Role[] = panel === "portal" ? PORTAL_ROLES : STAFF_ROLES;
  if (!user.roles.some((r) => roles.includes(r))) return { error: "panel", at: Date.now() }; // not this panel's person
  const groups = panel === "portal" ? PORTAL_GROUPS : STAFF_GROUPS;
  const on = formData.getAll("on").filter((v): v is string => typeof v === "string");
  const { sdb } = await getSchoolDb();
  const me = await sdb.user.findFirst({ where: { id: user.id }, select: { notificationsOff: true } });
  if (!me) return { error: "panel", at: Date.now() };
  await sdb.user.updateMany({ where: { id: user.id }, data: { notificationsOff: nextOff(me.notificationsOff, groups, on) } });
  revalidatePath(panel === "portal" ? "/portal/notifications" : "/admin/notifications");
  return { ok: true, at: Date.now() };
}
