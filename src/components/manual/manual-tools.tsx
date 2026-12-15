// The manual's two helpers in a frame's top bar: the "?" button (manual-help.tsx) and the
// "দেখিয়ে দিন" tour runner (manual-tour.tsx), with the chapters this user may read that explain a
// page. The school panel passes nothing (staff); the portal passes `portal` (guardian, student).
import { getCurrentUser } from "@/server/auth/dal";
import { PORTAL_ROLES, STAFF_ROLES } from "@/server/auth/permissions";
import { pageHelp } from "@/server/manual/manual";
import { ManualHelp } from "./manual-help";
import { ManualTour } from "./manual-tour";

async function items(portal: boolean) {
  const user = await getCurrentUser();
  const roles: readonly string[] = portal ? PORTAL_ROLES : STAFF_ROLES;
  if (!user || user.mustChangePassword || !user.roles.some((r) => roles.includes(r))) return null;
  return pageHelp(user.roles);
}

export async function ManualHelpButton({ portal = false }: { portal?: boolean }) {
  const list = await items(portal);
  return list ? <ManualHelp items={list} base={portal ? "/portal/manual" : "/admin/manual"} /> : null;
}

export async function ManualTourRunner({ portal = false }: { portal?: boolean }) {
  const list = await items(portal);
  return list && list.some((i) => i.tour.length) ? <ManualTour items={list} /> : null;
}
