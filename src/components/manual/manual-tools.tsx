// The manual's two helpers in the school panel's frame: the "?" button (manual-help.tsx) and the
// "দেখিয়ে দিন" tour runner (manual-tour.tsx), with the chapters this user may read that explain a page.
import { getCurrentUser } from "@/server/auth/dal";
import { STAFF_ROLES } from "@/server/auth/permissions";
import { pageHelp } from "@/server/manual/manual";
import { ManualHelp } from "./manual-help";
import { ManualTour } from "./manual-tour";

async function items() {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword || !user.roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r))) return null;
  return pageHelp(user.roles);
}

export async function ManualHelpButton() {
  const list = await items();
  return list ? <ManualHelp items={list} /> : null;
}

export async function ManualTourRunner() {
  const list = await items();
  return list && list.some((i) => i.tour.length) ? <ManualTour items={list} /> : null;
}
