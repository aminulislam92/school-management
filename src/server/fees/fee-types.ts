// Fee types of one school (ADMIN, US-6.1): admission, session, monthly tuition, exam fee ...
// Always called with `sdb`. A type that is already used (amounts, invoices, discounts, late-fee
// rule) can be renamed or switched off, but not deleted, and its frequency can't change —
// invoices already made depend on it.
import "server-only";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import type { FeeTypeInput } from "./fee-type-schema";

export * from "./fee-type-schema";

type Result = { ok: true; id?: number } | { ok: false; error: string; field?: string };

const usage = { structures: true, invoices: true, discounts: true } as const;

export async function listFeeTypes(sdb: SchoolDb) {
  const rows = await sdb.feeType.findMany({
    orderBy: [{ isActive: "desc" }, { id: "asc" }],
    select: { id: true, nameBn: true, nameEn: true, frequency: true, isActive: true, lateFeeRule: { select: { id: true } }, _count: { select: usage } },
  });
  return rows.map(({ _count, lateFeeRule, ...t }) => ({
    ...t,
    amounts: _count.structures,
    used: _count.structures + _count.invoices + _count.discounts > 0 || lateFeeRule !== null,
  }));
}
export type FeeTypeRow = Awaited<ReturnType<typeof listFeeTypes>>[number];

export function getFeeType(sdb: SchoolDb, id: number) {
  return sdb.feeType.findUnique({ where: { id }, select: { id: true, nameBn: true, nameEn: true, frequency: true, isActive: true } });
}

/** New type (id = null) or edit. */
export async function saveFeeType(sdb: SchoolDb, schoolId: number, id: number | null, input: FeeTypeInput, actorId: number): Promise<Result> {
  const before = id ? (await listFeeTypes(sdb)).find((t) => t.id === id) : null;
  if (id && !before) return { ok: false, error: "notFound", field: "form" };
  if (before?.used && before.frequency !== input.frequency) return { ok: false, error: "frequencyLocked", field: "frequency" };
  const taken = await sdb.feeType.count({ where: { ...(id ? { id: { not: id } } : {}), OR: [{ nameBn: input.nameBn }, { nameEn: input.nameEn }] } });
  if (taken) return { ok: false, error: "nameTaken", field: "nameEn" };

  let newId = id ?? 0;
  await sdb.$transaction(async (tx) => {
    if (id) await tx.feeType.update({ where: { id }, data: input });
    else newId = (await tx.feeType.create({ data: { schoolId, ...input } })).id;
    await audit(tx, {
      schoolId, userId: actorId, action: id ? "UPDATE" : "CREATE", entity: "FeeType", entityId: newId,
      ...(before ? { before: { nameBn: before.nameBn, nameEn: before.nameEn, frequency: before.frequency } } : {}),
      after: { ...input },
    });
  });
  return { ok: true, id: newId };
}

export async function setFeeTypeActive(sdb: SchoolDb, schoolId: number, id: number, active: boolean, actorId: number): Promise<Result> {
  const t = await getFeeType(sdb, id);
  if (!t) return { ok: false, error: "notFound" };
  if (t.isActive === active) return { ok: true };
  await sdb.$transaction(async (tx) => {
    await tx.feeType.update({ where: { id }, data: { isActive: active } });
    await audit(tx, { schoolId, userId: actorId, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "FeeType", entityId: id, before: { isActive: !active }, after: { isActive: active } });
  });
  return { ok: true };
}

/** Only a never-used type can be deleted (a typo); otherwise switch it off. */
export async function deleteFeeType(sdb: SchoolDb, schoolId: number, id: number, actorId: number): Promise<Result> {
  const t = (await listFeeTypes(sdb)).find((x) => x.id === id);
  if (!t) return { ok: false, error: "notFound" };
  if (t.used) return { ok: false, error: "feeTypeUsed" };
  await sdb.$transaction(async (tx) => {
    await tx.feeType.delete({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "FeeType", entityId: id, before: { nameEn: t.nameEn, frequency: t.frequency } });
  });
  return { ok: true };
}
