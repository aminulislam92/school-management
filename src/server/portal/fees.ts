// Fees in the portal (T5.16): only for a guardian, or a student when the school lets students
// see fees (SchoolSetting.studentCanSeeFees); only one's own children's payments.
import "server-only";
import type { Role } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { myChildren } from "./children";

/** May this portal user see fees at all? */
export async function portalFeesAllowed(sdb: SchoolDb, roles: readonly Role[]) {
  if (roles.includes("GUARDIAN")) return true;
  if (!roles.includes("STUDENT")) return false;
  return !!(await sdb.schoolSetting.findFirst({ select: { studentCanSeeFees: true } }))?.studentCanSeeFees;
}

/** Is this payment one of the user's own children's, and may they see fees? */
export async function portalOwnsPayment(sdb: SchoolDb, user: { id: number; roles: readonly Role[] }, paymentId: number): Promise<boolean> {
  if (!(await portalFeesAllowed(sdb, user.roles))) return false;
  const [p, kids] = await Promise.all([
    sdb.payment.findUnique({ where: { id: paymentId }, select: { enrollment: { select: { studentId: true } } } }),
    myChildren(sdb, { id: user.id, roles: [...user.roles] }),
  ]);
  return !!p && kids.some((k) => k.studentId === p.enrollment.studentId);
}
