// Fee amounts per session × class (× group) × fee type (ADMIN, US-6.2). Always called with `sdb`.
//   - one grid per session; a class with groups has an "all groups" amount and may override it per group
//   - an empty box = no such fee for that class; a group box left empty = same as "all groups"
//   - amounts are text → Decimal, never JS floats (src/lib/money.ts)
//   - changing an amount affects invoices made from now on, not ones already made
import "server-only";
import { TRANSPORT_FEE_TYPE } from "@/server/services/transport-fee";
import { Prisma, type SessionType } from "@prisma/client";
import { amountText, parseAmount } from "@/lib/money";
import { sessionTypeOf } from "@/server/academic/teachers";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";

/** Grid cell key: "classId:groupId|all:feeTypeId" — also the form field name. */
export const cellKey = (classId: number, groupId: number | null, feeTypeId: number) => `${classId}:${groupId ?? "all"}:${feeTypeId}`;

function parseKey(key: string) {
  const m = /^(\d+):(all|\d+):(\d+)$/.exec(key);
  return m ? { classId: Number(m[1]), groupId: m[2] === "all" ? null : Number(m[2]), feeTypeId: Number(m[3]) } : null;
}

/** Everything the grid needs for one session. */
export async function structureGrid(sdb: SchoolDb, sessionId: number) {
  const session = await sdb.academicSession.findUnique({ where: { id: sessionId }, select: { id: true, name: true, type: true, startDate: true } });
  if (!session) return null;
  const [classes, groups, feeTypes, rows] = await Promise.all([
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true, hasGroups: true } }),
    sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } }),
    // T17.3: not the transport fee (its amounts are on the routes)
    sdb.feeType.findMany({ where: { isActive: true, nameEn: { not: TRANSPORT_FEE_TYPE.nameEn } }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true, frequency: true } }),
    sdb.feeStructure.findMany({ where: { sessionId }, select: { classId: true, groupId: true, feeTypeId: true, amount: true } }),
  ]);
  return {
    session,
    classes: classes.filter((c) => sessionTypeOf(c.level) === session.type),
    groups,
    feeTypes,
    amounts: Object.fromEntries(rows.map((r) => [cellKey(r.classId, r.groupId, r.feeTypeId), amountText(r.amount)])) as Record<string, string>,
  };
}
export type StructureGrid = NonNullable<Awaited<ReturnType<typeof structureGrid>>>;

type SaveResult = { ok: true; changed: number } | { ok: false; error: string; cells?: string[] };

/**
 * Save the grid. `cells` is key → typed amount for every box shown; "" clears it.
 * Wrong amounts are all reported at once (`cells`), and nothing is saved then.
 */
export async function saveStructures(sdb: SchoolDb, schoolId: number, sessionId: number, cells: Record<string, string>, actorId: number): Promise<SaveResult> {
  const grid = await structureGrid(sdb, sessionId);
  if (!grid) return { ok: false, error: "session" };
  const classes = new Map(grid.classes.map((c) => [c.id, c]));
  const groups = new Map(grid.groups.map((g) => [g.id, g]));
  const types = new Map(grid.feeTypes.map((t) => [t.id, t]));

  const bad: string[] = [];
  const wanted: { key: string; classId: number; groupId: number | null; feeTypeId: number; amount: string }[] = [];
  for (const [key, raw] of Object.entries(cells)) {
    const k = parseKey(key);
    // Only boxes this grid shows: a class of this session, a group of a class with groups, an active fee type.
    if (!k || !classes.has(k.classId) || !types.has(k.feeTypeId) || (k.groupId !== null && (!classes.get(k.classId)!.hasGroups || !groups.has(k.groupId)))) {
      return { ok: false, error: "cell" };
    }
    const amount = parseAmount(raw);
    if (amount === null) bad.push(key);
    else wanted.push({ key, ...k, amount });
  }
  if (bad.length) return { ok: false, error: "amount", cells: bad };

  const changes = wanted.filter((w) => (grid.amounts[w.key] ?? "") !== w.amount);
  if (changes.length === 0) return { ok: true, changed: 0 };

  // Readable log: "Class Nine · Science · Monthly Tuition": "500.00" → "550.00".
  const label = (w: (typeof changes)[number]) =>
    [classes.get(w.classId)!.nameEn, w.groupId ? groups.get(w.groupId)!.nameEn : null, types.get(w.feeTypeId)!.nameEn].filter(Boolean).join(" · ");
  await sdb.$transaction(async (tx) => {
    for (const w of changes) {
      // groupId may be null: MySQL doesn't treat two NULLs as the same key, so no upsert — find, then write.
      const where = { sessionId, classId: w.classId, groupId: w.groupId, feeTypeId: w.feeTypeId };
      const old = await tx.feeStructure.findFirst({ where, select: { id: true } });
      if (w.amount === "") {
        if (old) await tx.feeStructure.delete({ where: { id: old.id } });
      } else if (old) {
        await tx.feeStructure.update({ where: { id: old.id }, data: { amount: new Prisma.Decimal(w.amount) } });
      } else {
        await tx.feeStructure.create({ data: { schoolId, ...where, amount: new Prisma.Decimal(w.amount) } });
      }
    }
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "FeeStructure", entityId: `session ${grid.session.name}`,
      before: Object.fromEntries(changes.map((w) => [label(w), grid.amounts[w.key] ?? null])),
      after: Object.fromEntries(changes.map((w) => [label(w), w.amount || null])),
    });
  });
  return { ok: true, changed: changes.length };
}

/** The session of the same type just before this one (where "copy" copies from). */
export async function previousSession(sdb: SchoolDb, session: { id: number; type: SessionType; startDate: Date }) {
  return sdb.academicSession.findFirst({
    where: { type: session.type, startDate: { lt: session.startDate } },
    orderBy: { startDate: "desc" },
    select: { id: true, name: true, _count: { select: { feeStructures: true } } },
  });
}

/** Copy last session's amounts into this session's empty boxes. Returns how many were copied. */
export async function copyStructures(sdb: SchoolDb, schoolId: number, fromSessionId: number, toSessionId: number, actorId: number): Promise<SaveResult> {
  const [from, to] = await Promise.all([structureGrid(sdb, fromSessionId), structureGrid(sdb, toSessionId)]);
  if (!from || !to || from.session.id === to.session.id || from.session.type !== to.session.type) return { ok: false, error: "session" };
  const allowed = new Set<string>();
  for (const c of to.classes) {
    for (const t of to.feeTypes) {
      allowed.add(cellKey(c.id, null, t.id));
      if (c.hasGroups) for (const g of to.groups) allowed.add(cellKey(c.id, g.id, t.id));
    }
  }
  const copy = Object.entries(from.amounts).filter(([key]) => allowed.has(key) && !(key in to.amounts));
  if (copy.length === 0) return { ok: true, changed: 0 };
  await sdb.$transaction(async (tx) => {
    for (const [key, amount] of copy) {
      await tx.feeStructure.create({ data: { schoolId, sessionId: to.session.id, ...parseKey(key)!, amount: new Prisma.Decimal(amount) } });
    }
    await audit(tx, { schoolId, userId: actorId, action: "COPY", entity: "FeeStructure", entityId: `session ${to.session.name}`, after: { from: from.session.name, amounts: copy.length } });
  });
  return { ok: true, changed: copy.length };
}
