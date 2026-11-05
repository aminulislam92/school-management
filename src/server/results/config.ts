// How each class's final (year-end) result is worked out, per session (ADMIN, US-7.4):
//   FINAL_ONLY  one exam's marks (usually the annual exam)
//   WEIGHTED    several exams, weights adding up to 100 (services/weighted-result.ts)
// plus the grade scale. Always called with `sdb`. The exams must be this session's and include
// the class. The same settings can be saved for several classes at once ("also for").
// Changing a class whose final result was already processed is allowed, with a warning on the
// page: the result has to be processed again (T4.8).
import "server-only";
import { Prisma, type Level } from "@prisma/client";
import { audit } from "@/server/audit";
import { sessionTypeOf } from "@/server/academic/teachers";
import type { SchoolDb } from "@/server/db/school-db";
import type { ConfigInput } from "./config-schema";

// Exams in the order of the year: class tests, half-yearly, pre-test, test, annual.
const TYPE_ORDER = ["CLASS_TEST", "HALF_YEARLY", "PRE_TEST", "TEST", "ANNUAL", "OTHER"];
const byYearOrder = (a: { id: number; type: string }, b: { id: number; type: string }) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.id - b.id;

export async function configOverview(sdb: SchoolDb, sessionId: number) {
  const session = await sdb.academicSession.findUnique({ where: { id: sessionId }, select: { id: true, name: true, type: true } });
  if (!session) return null;
  const [classes, exams, scales, configs, batches] = await Promise.all([
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true } }),
    sdb.exam.findMany({ where: { sessionId }, orderBy: [{ startDate: "asc" }, { id: "asc" }], select: { id: true, name: true, type: true, classes: { select: { classId: true } } } }),
    sdb.gradeScale.findMany({ orderBy: [{ isDefault: "desc" }, { id: "asc" }], select: { id: true, name: true, level: true, isDefault: true, _count: { select: { items: true } } } }),
    sdb.resultConfig.findMany({
      where: { sessionId },
      select: { classId: true, method: true, finalExamId: true, gradeScaleId: true, weights: { orderBy: { id: "asc" }, select: { examId: true, weightPercent: true } } },
    }),
    sdb.resultBatch.groupBy({ by: ["classId"], where: { sessionId, kind: "FINAL" }, _count: { _all: true } }),
  ]);
  const processed = new Set(batches.map((b) => b.classId));
  return {
    session,
    scales,
    classes: classes
      .filter((c) => sessionTypeOf(c.level as Level) === session.type)
      .map((c) => {
        const cfg = configs.find((x) => x.classId === c.id);
        return {
          id: c.id, nameBn: c.nameBn, nameEn: c.nameEn, level: c.level,
          exams: exams.filter((e) => e.classes.some((x) => x.classId === c.id)).map((e) => ({ id: e.id, name: e.name, type: e.type })).sort(byYearOrder),
          config: cfg ? { ...cfg, weights: cfg.weights.map((w) => ({ examId: w.examId, weight: w.weightPercent.toNumber() })) } : null,
          processed: processed.has(c.id),
        };
      }),
  };
}
export type ConfigOverview = NonNullable<Awaited<ReturnType<typeof configOverview>>>;

export type SaveConfigResult =
  | { ok: true; saved: number[]; skipped: number[]; reprocess: number[] } // class ids
  | { ok: false; errors: Record<string, string> };

/** Save for `classId` and, where the chosen exams cover them, for `alsoClassIds`. */
export async function saveResultConfig(
  sdb: SchoolDb, schoolId: number, sessionId: number, classId: number, alsoClassIds: number[], input: ConfigInput, actorId: number,
): Promise<SaveConfigResult> {
  const overview = await configOverview(sdb, sessionId);
  if (!overview) return { ok: false, errors: { form: "session" } };
  const target = overview.classes.find((c) => c.id === classId);
  if (!target) return { ok: false, errors: { form: "class" } };
  const scale = overview.scales.find((s) => s.id === input.gradeScaleId);
  if (!scale) return { ok: false, errors: { gradeScaleId: "scale" } };
  const examIds = input.method === "FINAL_ONLY" ? [input.finalExamId!] : input.weights.map((w) => w.examId);
  const covers = (c: (typeof overview.classes)[number]) => examIds.every((id) => c.exams.some((e) => e.id === id));
  if (!covers(target)) return { ok: false, errors: { [input.method === "FINAL_ONLY" ? "finalExamId" : "weights"]: "examNotForClass" } };

  const others = overview.classes.filter((c) => c.id !== classId && alsoClassIds.includes(c.id));
  const classes = [target, ...others.filter(covers)];
  const skipped = others.filter((c) => !covers(c)).map((c) => c.id);
  const examName = (id: number) => target.exams.find((e) => e.id === id)?.name ?? String(id);
  const describe = (cfg: { method: string; finalExamId: number | null; gradeScaleId: number; weights: { examId: number; weight: number }[] } | null, c: (typeof overview.classes)[number]) =>
    cfg && {
      method: cfg.method,
      exams: cfg.method === "FINAL_ONLY" ? (c.exams.find((e) => e.id === cfg.finalExamId)?.name ?? null) : cfg.weights.map((w) => `${c.exams.find((e) => e.id === w.examId)?.name ?? w.examId} ${w.weight}%`).join(" + "),
      scale: overview.scales.find((s) => s.id === cfg.gradeScaleId)?.name ?? null,
    };

  await sdb.$transaction(async (tx) => {
    for (const c of classes) {
      const data = { method: input.method, finalExamId: input.method === "FINAL_ONLY" ? input.finalExamId : null, gradeScaleId: input.gradeScaleId };
      const row = await tx.resultConfig.upsert({
        where: { sessionId_classId: { sessionId, classId: c.id } },
        update: data,
        create: { schoolId, sessionId, classId: c.id, ...data },
        select: { id: true },
      });
      await tx.resultConfigWeight.deleteMany({ where: { resultConfigId: row.id } });
      if (input.method === "WEIGHTED") {
        await tx.resultConfigWeight.createMany({ data: input.weights.map((w) => ({ resultConfigId: row.id, examId: w.examId, weightPercent: new Prisma.Decimal(w.weight) })) });
      }
      await audit(tx, {
        schoolId, userId: actorId, action: "UPDATE", entity: "ResultConfig", entityId: `${overview.session.name} / ${c.nameEn}`,
        before: describe(c.config, c) ?? { method: null },
        after: { method: input.method, exams: input.method === "FINAL_ONLY" ? examName(input.finalExamId!) : input.weights.map((w) => `${examName(w.examId)} ${w.weight}%`).join(" + "), scale: scale.name },
      });
    }
  });
  return { ok: true, saved: classes.map((c) => c.id), skipped, reprocess: classes.filter((c) => c.processed).map((c) => c.id) };
}
