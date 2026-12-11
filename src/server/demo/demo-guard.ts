// Is this a demo school (T22.2)? In a demo school nothing leaves the platform for real: SMS are
// written to the log as cancelled ("demo") and never sent, no online payment opens, gateway
// settings can't be switched on, and the shared demo logins can't be locked away (no password
// changes or resets, no switching a login off). `sdb.school` is the current school only.
import { db } from "@/lib/db";
import type { SchoolDb } from "@/server/db/school-db";

export async function isDemoSchool(sdb: SchoolDb): Promise<boolean> {
  return !!(await sdb.school.findFirst({ select: { isDemo: true } }))?.isDemo;
}

/** The same by id (null: the main site / super admin — never a demo). */
export async function isDemoSchoolId(schoolId: number | null): Promise<boolean> {
  if (!schoolId) return false;
  return !!(await db.school.findUnique({ where: { id: schoolId }, select: { isDemo: true } }))?.isDemo;
}

/** The error key every refused action returns in a demo school. */
export const DEMO_REFUSAL = "demo";
