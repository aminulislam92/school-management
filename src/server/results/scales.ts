// A school's grade scales (ADMIN, US-7.3): list, add, change, delete. Always called with `sdb`.
// Rules for the form: scale-schema.ts. A result is a snapshot (process.ts), so changing a scale
// changes nothing already processed until that class is processed again; the page says how many
// classes use the scale. A scale a result config uses can't be deleted, nor the last scale.
// Every change is in AuditLog (bands as one readable line).
import "server-only";
import { Prisma, type Level } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import type { MarksRounding } from "@/server/services/gpa";
import { describeBands, pickScale, type ScaleInput } from "./scale-schema";

const ITEMS = { orderBy: { minPercent: "desc" }, select: { minPercent: true, maxPercent: true, letter: true, point: true, isFail: true } } as const;
type ItemRow = { minPercent: Prisma.Decimal; maxPercent: Prisma.Decimal; letter: string; point: Prisma.Decimal; isFail: boolean };
const bandsOf = (items: ItemRow[]) => items.map((i) => ({ letter: i.letter, minPercent: i.minPercent.toNumber(), maxPercent: i.maxPercent.toNumber(), point: i.point.toNumber(), isFail: i.isFail }));

export async function listScales(sdb: SchoolDb) {
  const rows = await sdb.gradeScale.findMany({
    orderBy: [{ level: "asc" }, { isDefault: "desc" }, { id: "asc" }],
    select: { id: true, name: true, level: true, isDefault: true, items: ITEMS, _count: { select: { resultConfigs: true } } },
  });
  return rows.map((s) => ({ id: s.id, name: s.name, level: s.level, isDefault: s.isDefault, bands: bandsOf(s.items), used: s._count.resultConfigs }));
}
export type ScaleRow = Awaited<ReturnType<typeof listScales>>[number];

export async function getScale(sdb: SchoolDb, id: number) {
  return (await listScales(sdb)).find((s) => s.id === id) ?? null;
}

export type SaveScaleResult = { ok: true; id: number } | { ok: false; errors: Record<string, string> };

/** Add (id = null) or change a scale. "Default" takes the mark off the other scales of the same level. */
export async function saveScale(sdb: SchoolDb, schoolId: number, id: number | null, input: ScaleInput, actorId: number): Promise<SaveScaleResult> {
  const before = id === null ? null : await getScale(sdb, id);
  if (id !== null && !before) return { ok: false, errors: { form: "notFound" } };
  const sameName = await sdb.gradeScale.findFirst({ where: { name: input.name, ...(id !== null ? { NOT: { id } } : {}) }, select: { id: true } });
  if (sameName) return { ok: false, errors: { name: "nameTaken" } };

  const savedId = await sdb.$transaction(async (tx) => {
    if (input.isDefault) await tx.gradeScale.updateMany({ where: { level: input.level, isDefault: true, ...(id !== null ? { NOT: { id } } : {}) }, data: { isDefault: false } });
    const data = { name: input.name, level: input.level, isDefault: input.isDefault };
    const row = id === null
      ? await tx.gradeScale.create({ data: { schoolId, ...data }, select: { id: true } })
      : await tx.gradeScale.update({ where: { id }, data, select: { id: true } });
    await tx.gradeScaleItem.deleteMany({ where: { gradeScaleId: row.id } });
    if (input.bands.length) {
      await tx.gradeScaleItem.createMany({
        data: input.bands.map((b) => ({
          gradeScaleId: row.id, letter: b.letter, isFail: b.isFail,
          minPercent: new Prisma.Decimal(b.minPercent), maxPercent: new Prisma.Decimal(b.maxPercent), point: new Prisma.Decimal(b.point),
        })),
      });
    }
    await audit(tx, {
      schoolId, userId: actorId, action: id === null ? "CREATE" : "UPDATE", entity: "GradeScale", entityId: input.name,
      ...(before ? { before: { name: before.name, level: before.level ?? "ALL", isDefault: before.isDefault, bands: describeBands(before.bands) } } : {}),
      after: { name: input.name, level: input.level ?? "ALL", isDefault: input.isDefault, bands: describeBands(input.bands) },
    });
    return row.id;
  });
  return { ok: true, id: savedId };
}

/** Delete a scale no result config uses (and never the last one). */
export async function deleteScale(sdb: SchoolDb, schoolId: number, id: number, actorId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const scales = await listScales(sdb);
  const s = scales.find((x) => x.id === id);
  if (!s) return { ok: false, error: "notFound" };
  if (s.used > 0) return { ok: false, error: "inUse" };
  if (scales.length === 1) return { ok: false, error: "lastScale" };
  await sdb.$transaction(async (tx) => {
    await tx.gradeScaleItem.deleteMany({ where: { gradeScaleId: id } });
    await tx.gradeScale.delete({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "GradeScale", entityId: s.name, before: { name: s.name, level: s.level ?? "ALL", isDefault: s.isDefault, bands: describeBands(s.bands) } });
  });
  return { ok: true };
}

/**
 * The scale a class uses: its result config's, else pickScale (its level's default …).
 * Processing, the marksheet's grade table and the review use this one choice.
 */
export async function scaleForClass(sdb: SchoolDb, sessionId: number, classId: number) {
  const [config, cls, scales] = await Promise.all([
    sdb.resultConfig.findUnique({ where: { sessionId_classId: { sessionId, classId } }, select: { gradeScaleId: true } }),
    sdb.schoolClass.findUnique({ where: { id: classId }, select: { level: true } }),
    sdb.gradeScale.findMany({ select: { id: true, name: true, level: true, isDefault: true, items: ITEMS } }),
  ]);
  const s = config ? scales.find((x) => x.id === config.gradeScaleId) : pickScale(scales, (cls?.level ?? null) as Level | null);
  return s ? { id: s.id, name: s.name, bands: bandsOf(s.items) } : null;
}

/** The school's rule for fractional marks in results (T4.20). Takes effect when a result is processed. */
export async function marksRounding(sdb: SchoolDb): Promise<MarksRounding> {
  return (await sdb.schoolSetting.findFirst({ select: { marksRounding: true } }))?.marksRounding ?? "NONE";
}

export async function saveMarksRounding(sdb: SchoolDb, schoolId: number, rounding: MarksRounding, actorId: number): Promise<{ changed: boolean }> {
  const before = await marksRounding(sdb);
  if (before === rounding) return { changed: false };
  await sdb.$transaction(async (tx) => {
    await tx.schoolSetting.update({ where: { schoolId }, data: { marksRounding: rounding } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SchoolSetting", entityId: String(schoolId), before: { marksRounding: before }, after: { marksRounding: rounding } });
  });
  return { changed: true };
}
