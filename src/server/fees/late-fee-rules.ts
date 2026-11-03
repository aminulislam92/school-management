// Late-fee rules per fee type (ADMIN, US-6.5). Always called with `sdb`.
// One rule per fee type. `dueDay` is the day of the month monthly fees are due (used when
// monthly invoices are made; invoices already made keep their due date).
import "server-only";
import { Prisma } from "@prisma/client";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import type { LateFeeInput } from "./late-fee-schema";

export * from "./late-fee-schema";

/** Active fee types, each with its rule (or null). */
export async function listLateFeeRules(sdb: SchoolDb) {
  const types = await sdb.feeType.findMany({
    where: { isActive: true },
    orderBy: { id: "asc" },
    select: { id: true, nameBn: true, nameEn: true, frequency: true, lateFeeRule: { select: { dueDay: true, type: true, amount: true, maxAmount: true, isActive: true } } },
  });
  return types.map(({ lateFeeRule: r, ...t }) => ({
    ...t,
    rule: r && { ...r, amount: amountText(r.amount), maxAmount: r.maxAmount === null ? null : amountText(r.maxAmount) },
  }));
}

export async function saveLateFeeRule(sdb: SchoolDb, schoolId: number, feeTypeId: number, input: LateFeeInput, actorId: number): Promise<{ ok: true; changed: boolean } | { ok: false; error: string }> {
  const ft = (await listLateFeeRules(sdb)).find((t) => t.id === feeTypeId);
  if (!ft) return { ok: false, error: "feeTypeId" };
  const data = { dueDay: input.dueDay, type: input.type, amount: new Prisma.Decimal(input.amount), maxAmount: input.maxAmount === null ? null : new Prisma.Decimal(input.maxAmount), isActive: input.isActive };
  let changed = false;
  await sdb.$transaction(async (tx) => {
    changed = await audit(tx, {
      schoolId, userId: actorId, action: ft.rule ? "UPDATE" : "CREATE", entity: "LateFeeRule", entityId: ft.nameEn,
      before: ft.rule ? { ...ft.rule } : {},
      after: { ...input },
    });
    if (!changed) return;
    const old = await tx.lateFeeRule.findFirst({ where: { feeTypeId }, select: { id: true } });
    if (old) await tx.lateFeeRule.update({ where: { id: old.id }, data });
    else await tx.lateFeeRule.create({ data: { schoolId, feeTypeId, ...data } });
  });
  return { ok: true, changed };
}
