// Is the super admin's entry into a school (T6.17) still open? Read on every request of such a
// session: ending it (the banner's "leave", or the time running out) logs the browser out at once.
import "server-only";
import { db } from "@/lib/db";

export async function impersonationOpen(logId: number, superId: number, schoolId: number | null, now = new Date()): Promise<boolean> {
  if (schoolId === null) return false;
  const row = await db.impersonation.findUnique({ where: { id: logId }, select: { superUserId: true, schoolId: true, endedAt: true, until: true } });
  return !!row && row.superUserId === superId && row.schoolId === schoolId && !row.endedAt && !!row.until && row.until > now;
}
