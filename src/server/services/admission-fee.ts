// T10.3: a chosen child's admission fee — the class's one-time fees (admission, session …) from
// the fee setup, for the child's group. Pure. Money as strings, summed in paisa.
import { fromPaisa, toPaisa, type Money } from "./fees";

export type FeeStructureRow = {
  feeTypeId: number; groupId: number | null; amount: Money;
  feeType: { nameBn: string; nameEn: string; frequency: string; isActive: boolean };
};
export type AdmissionFeeLine = { feeTypeId: number; nameBn: string; nameEn: string; amount: Money };

/**
 * One line per active one-time fee type: the child's group's own amount when the setup has one,
 * else the whole class's. Zero amounts and the fee types in `skip` (by English name: the board's
 * form fill-up fee) are left out. Ordered as the fee types were made.
 */
export function admissionFeeLines(rows: readonly FeeStructureRow[], groupId: number | null, skip: readonly string[] = []): { lines: AdmissionFeeLine[]; total: Money } {
  const byType = new Map<number, FeeStructureRow>();
  for (const r of rows) {
    if (r.feeType.frequency !== "ONE_TIME" || !r.feeType.isActive || skip.includes(r.feeType.nameEn)) continue;
    if (r.groupId !== null && r.groupId !== groupId) continue;
    const had = byType.get(r.feeTypeId);
    if (!had || (had.groupId === null && r.groupId !== null)) byType.set(r.feeTypeId, r); // the group's own wins
  }
  const lines = [...byType.values()]
    .filter((r) => toPaisa(r.amount) > 0)
    .sort((a, b) => a.feeTypeId - b.feeTypeId)
    .map((r) => ({ feeTypeId: r.feeTypeId, nameBn: r.feeType.nameBn, nameEn: r.feeType.nameEn, amount: fromPaisa(toPaisa(r.amount)) }));
  return { lines, total: fromPaisa(lines.reduce((s, l) => s + toPaisa(l.amount), 0)) };
}

/** Lines saved with a payment (JSON) read back; null when they don't look right. */
export function readFeeLines(stored: unknown): AdmissionFeeLine[] | null {
  if (!Array.isArray(stored)) return null;
  const out: AdmissionFeeLine[] = [];
  for (const x of stored) {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    if (typeof o.feeTypeId !== "number" || typeof o.nameBn !== "string" || typeof o.nameEn !== "string" || typeof o.amount !== "string") return null;
    out.push({ feeTypeId: o.feeTypeId, nameBn: o.nameBn, nameEn: o.nameEn, amount: o.amount });
  }
  return out;
}
