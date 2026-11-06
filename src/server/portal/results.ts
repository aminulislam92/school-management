// A result in the portal (T5.15): only a result of one of the user's own children, and only
// once it is visible (published and its time has come). Anything else is "not found", for the
// page and for the PDF alike.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { isVisible } from "@/server/results/publish-time";

/** The student the result belongs to, if they are one of `studentIds` and it is visible now. */
export async function visibleResultOwner(sdb: SchoolDb, studentIds: readonly number[], resultId: number, now: Date): Promise<number | null> {
  if (!Number.isInteger(resultId) || resultId <= 0) return null;
  const r = await sdb.result.findUnique({ where: { id: resultId }, select: { enrollment: { select: { studentId: true } }, batch: { select: { status: true, publishedAt: true } } } });
  if (!r || !studentIds.includes(r.enrollment.studentId) || !isVisible(r.batch, now)) return null;
  return r.enrollment.studentId;
}
