// A school must always keep at least one ADMIN who can log in — otherwise nobody
// can manage staff, settings or fix mistakes, and only the super admin could help.

import type { Role } from "@prisma/client";

/**
 * Would this change leave the school with no active admin?
 * @param activeAdminUserIds users who are ADMIN and active right now
 * @param change the user being changed: their new roles and/or whether they stay active
 */
export function leavesNoAdmin(activeAdminUserIds: number[], change: { userId: number; roles?: readonly Role[]; active?: boolean }): boolean {
  if (!activeAdminUserIds.includes(change.userId)) return false; // not an admin now: can't remove the last one
  if (activeAdminUserIds.some((id) => id !== change.userId)) return false; // another admin remains
  const staysAdmin = (change.roles ? change.roles.includes("ADMIN") : true) && (change.active ?? true);
  return !staysAdmin;
}
