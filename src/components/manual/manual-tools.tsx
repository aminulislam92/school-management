// The manual's two helpers in a frame's top bar: the "?" button (manual-help.tsx) and the
// "দেখিয়ে দিন" tour runner (manual-tour.tsx), with the chapters this user may read that explain a
// page. `frame`: the school panel (staff, the default), the portal (guardian, student) or the
// super admin's panel — who may see them, and where that frame's manual lives.
import type { Role } from "@prisma/client";
import { getCurrentUser } from "@/server/auth/dal";
import { PORTAL_ROLES, STAFF_ROLES } from "@/server/auth/permissions";
import { pageHelp } from "@/server/manual/manual";
import { ManualHelp } from "./manual-help";
import { ManualTour } from "./manual-tour";

type Frame = "panel" | "portal" | "super";
const ROLES: Record<Frame, readonly Role[]> = { panel: STAFF_ROLES, portal: PORTAL_ROLES, super: ["SUPER_ADMIN"] };
const BASE: Record<Frame, string> = { panel: "/admin/manual", portal: "/portal/manual", super: "/super/manual" };

async function items(frame: Frame) {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword || !user.roles.some((r) => ROLES[frame].includes(r))) return null;
  return pageHelp(user.roles);
}

export async function ManualHelpButton({ frame = "panel" }: { frame?: Frame }) {
  const list = await items(frame);
  return list ? <ManualHelp items={list} base={BASE[frame]} /> : null;
}

export async function ManualTourRunner({ frame = "panel" }: { frame?: Frame }) {
  const list = await items(frame);
  return list && list.some((i) => i.tour.length) ? <ManualTour items={list} /> : null;
}
