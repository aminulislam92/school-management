// What staff owe the library (T16.3 card fees, T16.5 late fines), for accounts: the money is
// taken at the counter and marked PAID with its receipt number; an admin may waive one with a
// reason. Both logged; nothing deleted. Always `sdb`; the caller checks fee.collect / lateFee.waive.
import "server-only";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";

type Result = { ok: true } | { ok: false; error: string };

/** Dues still owed (oldest first), and the last settled ones. */
export async function libraryDues(sdb: SchoolDb) {
  const select = { id: true, kind: true, description: true, amount: true, status: true, receiptNo: true, reason: true, createdAt: true, settledAt: true, staff: { select: { nameBn: true, nameEn: true, designation: true } } } as const;
  const [open, settled] = await Promise.all([
    sdb.libraryDue.findMany({ where: { status: "DUE" }, orderBy: { id: "asc" }, take: 500, select }),
    sdb.libraryDue.findMany({ where: { status: { not: "DUE" } }, orderBy: { settledAt: "desc" }, take: 30, select }),
  ]);
  return { open, settled };
}

async function settle(sdb: SchoolDb, schoolId: number, actorId: number, id: number, to: "PAID" | "WAIVED", note: { receiptNo?: string; reason?: string }, now: Date): Promise<Result> {
  const d = await sdb.libraryDue.findFirst({ where: { id }, select: { id: true, status: true, description: true, amount: true, staff: { select: { nameEn: true } } } });
  if (!d) return { ok: false, error: "notFound" };
  return sdb.$transaction(async (tx) => {
    const took = await tx.libraryDue.updateMany({ where: { id, status: "DUE" }, data: { status: to, receiptNo: note.receiptNo ?? null, reason: note.reason ?? null, settledAt: now, settledById: actorId } });
    if (took.count !== 1) return { ok: false as const, error: "settled" };
    await audit(tx, {
      schoolId, userId: actorId, action: to === "PAID" ? "PAID" : "WAIVE", entity: "LibraryDue", entityId: id,
      before: { status: "DUE" }, after: { status: to, staff: d.staff.nameEn, description: d.description, amount: amountText(d.amount), receiptNo: note.receiptNo ?? null, reason: note.reason ?? null },
    });
    return { ok: true as const };
  });
}

/** Paid at the counter: the receipt number written on the paper receipt. */
export function markDuePaid(sdb: SchoolDb, schoolId: number, actorId: number, id: number, receiptNo: string, now = new Date()) {
  const r = receiptNo.replace(/\s+/g, " ").trim();
  if (!r || r.length > 40) return Promise.resolve({ ok: false as const, error: "receiptNo" });
  return settle(sdb, schoolId, actorId, id, "PAID", { receiptNo: r }, now);
}

/** Waived by an admin, with a reason. */
export function waiveDue(sdb: SchoolDb, schoolId: number, actorId: number, id: number, reason: string, now = new Date()) {
  const r = reason.replace(/\s+/g, " ").trim();
  if (!r || r.length > 200) return Promise.resolve({ ok: false as const, error: "reason" });
  return settle(sdb, schoolId, actorId, id, "WAIVED", { reason: r }, now);
}
