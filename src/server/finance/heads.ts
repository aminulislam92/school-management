// The school's income and expense heads (খাত, T21.1). A school starts with the default list the
// first time it is needed (ensureHeads), together with the categories its older expenses were typed
// under, which are linked to their head. Heads are renamed (their expenses follow), added, switched
// off (gone from the forms, kept in the books) and ordered — never deleted. Every change is audited.
import "server-only";
import type { FinanceKind } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { DEFAULT_HEADS, MAX_HEADS } from "./heads-schema";

const select = { id: true, kind: true, nameBn: true, nameEn: true, isActive: true, sortOrder: true, _count: { select: { expenses: true, incomes: true } } } as const;

/** The first time: the default list, the older expenses' typed categories as heads, linked. Once only. */
export async function ensureHeads(sdb: SchoolDb, schoolId: number) {
  if (await sdb.financeHead.count()) return false;
  const typed = await sdb.expense.groupBy({ by: ["category"], where: { headId: null }, _count: { _all: true }, orderBy: { _count: { category: "desc" } } });
  await sdb.$transaction(async (tx) => {
    if (await tx.financeHead.count()) return; // two pages at once
    for (const kind of ["INCOME", "EXPENSE"] as const) {
      const names = DEFAULT_HEADS[kind].map((h) => ({ nameBn: h.bn, nameEn: h.en as string | null }));
      if (kind === "EXPENSE") {
        const known = new Set(names.flatMap((n) => [n.nameBn.toLowerCase(), (n.nameEn ?? "").toLowerCase()]));
        for (const t of typed) if (t.category && !known.has(t.category.toLowerCase())) { names.push({ nameBn: t.category.slice(0, 60), nameEn: null }); known.add(t.category.toLowerCase()); }
      }
      await tx.financeHead.createMany({ data: names.map((n, i) => ({ schoolId, kind, ...n, sortOrder: i })), skipDuplicates: true });
    }
    // the older expenses: to the head of the same name (Bangla or English)
    const heads = await tx.financeHead.findMany({ where: { kind: "EXPENSE" }, select: { id: true, nameBn: true, nameEn: true } });
    for (const t of typed) {
      const h = heads.find((x) => [x.nameBn, x.nameEn].some((n) => n && n.toLowerCase() === t.category.toLowerCase()));
      if (h) await tx.expense.updateMany({ where: { category: t.category, headId: null }, data: { headId: h.id } });
    }
    await audit(tx, { schoolId, userId: null, action: "CREATE", entity: "FinanceHead", entityId: "defaults", after: { heads: await tx.financeHead.count(), linkedCategories: typed.length } });
  });
  return true;
}

export async function listHeads(sdb: SchoolDb, kind?: FinanceKind) {
  return sdb.financeHead.findMany({ where: kind ? { kind } : {}, orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { id: "asc" }], select });
}
export type HeadRow = Awaited<ReturnType<typeof listHeads>>[number];

/** The switched-on heads of a kind, for a form. */
export function activeHeads(sdb: SchoolDb, kind: FinanceKind) {
  return sdb.financeHead.findMany({ where: { kind, isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, nameBn: true, nameEn: true } });
}

type Names = { nameBn: string; nameEn: string | null };
type Result = { ok: true } | { ok: false; error: "taken" | "tooMany" | "notFound" };

const taken = async (sdb: SchoolDb, kind: FinanceKind, nameBn: string, not?: number) =>
  Boolean(await sdb.financeHead.findFirst({ where: { kind, nameBn, ...(not ? { NOT: { id: not } } : {}) }, select: { id: true } }));

export async function addHead(sdb: SchoolDb, schoolId: number, kind: FinanceKind, names: Names, actorId: number): Promise<Result> {
  if (await taken(sdb, kind, names.nameBn)) return { ok: false, error: "taken" };
  return sdb.$transaction(async (tx) => {
    if ((await tx.financeHead.count({ where: { kind } })) >= MAX_HEADS) return { ok: false as const, error: "tooMany" as const };
    const last = await tx.financeHead.findFirst({ where: { kind }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const h = await tx.financeHead.create({ data: { schoolId, kind, ...names, sortOrder: (last?.sortOrder ?? -1) + 1 } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "FinanceHead", entityId: h.id, after: { kind, ...names } });
    return { ok: true as const };
  });
}

/** A new name; the expenses entered under it show the new name too. */
export async function renameHead(sdb: SchoolDb, schoolId: number, id: number, names: Names, actorId: number): Promise<Result> {
  const h = await sdb.financeHead.findFirst({ where: { id }, select: { kind: true, nameBn: true, nameEn: true } });
  if (!h) return { ok: false, error: "notFound" };
  if (await taken(sdb, h.kind, names.nameBn, id)) return { ok: false, error: "taken" };
  await sdb.$transaction(async (tx) => {
    await tx.financeHead.updateMany({ where: { id }, data: names });
    if (h.nameBn !== names.nameBn) await tx.expense.updateMany({ where: { headId: id }, data: { category: names.nameBn } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "FinanceHead", entityId: id, before: { nameBn: h.nameBn, nameEn: h.nameEn }, after: names });
  });
  return { ok: true };
}

export async function setHeadActive(sdb: SchoolDb, schoolId: number, id: number, on: boolean, actorId: number) {
  const h = await sdb.financeHead.findFirst({ where: { id }, select: { nameBn: true, isActive: true } });
  if (!h || h.isActive === on) return;
  await sdb.$transaction(async (tx) => {
    await tx.financeHead.updateMany({ where: { id }, data: { isActive: on } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "FinanceHead", entityId: id, before: { nameBn: h.nameBn, isActive: h.isActive }, after: { nameBn: h.nameBn, isActive: on } });
  });
}

/** One place up (-1) or down (1) within its kind. */
export async function moveHead(sdb: SchoolDb, schoolId: number, id: number, step: -1 | 1, actorId: number) {
  const h = await sdb.financeHead.findFirst({ where: { id }, select: { kind: true } });
  if (!h) return;
  const rows = await listHeads(sdb, h.kind);
  const at = rows.findIndex((x) => x.id === id);
  const to = at + step;
  if (at < 0 || to < 0 || to >= rows.length) return;
  [rows[at], rows[to]] = [rows[to], rows[at]];
  await sdb.$transaction(async (tx) => {
    for (const [i, x] of rows.entries()) await tx.financeHead.updateMany({ where: { id: x.id }, data: { sortOrder: i } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "FinanceHead", entityId: id, before: { position: at + 1 }, after: { position: to + 1 } });
  });
}

/** The switched-on expense head with this name (what the expense form sends), or null. */
export function expenseHeadNamed(sdb: SchoolDb, name: string) {
  return sdb.financeHead.findFirst({ where: { kind: "EXPENSE", isActive: true, nameBn: name }, select: { id: true, nameBn: true } });
}
