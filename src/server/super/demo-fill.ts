// The super admin fills a demo school from its page (T22.3): one demo at a time, only in a school
// marked as a demo school, acting as its first active admin (so the entries are the school's own,
// as if done in the school). Each run — its result or its error — goes to the school's audit log
// ("DEMO_FILL"), which is also where the page reads when each demo last ran. Plain `db`: super admin only.
import "server-only";
import { db } from "@/lib/db";
import { DEMO_STEPS, runDemoStep, type DemoStep, type DemoSummary } from "@/server/demo/registry";

export type DemoFillResult = { ok: true; summary: DemoSummary } | { ok: false; error: "notFound" | "notDemo" | "noAdmin" | "failed"; message?: string };

export async function fillDemoStep(schoolId: number, step: DemoStep, actorId: number, now = new Date()): Promise<DemoFillResult> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { isDemo: true } });
  if (!school) return { ok: false, error: "notFound" };
  if (!school.isDemo) return { ok: false, error: "notDemo" };
  const admin = await db.user.findFirst({ where: { schoolId, isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) return { ok: false, error: "noAdmin" };
  const log = (after: Record<string, unknown>) =>
    db.auditLog.create({ data: { schoolId, userId: actorId, action: "DEMO_FILL", entity: "Demo", entityId: step, after: { step, ...after } } });
  try {
    const summary = await runDemoStep(step, { schoolId, adminId: admin.id, now });
    await log({ result: summary });
    return { ok: true, summary };
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    await log({ error: message });
    return { ok: false, error: "failed", message };
  }
}

export type DemoRun = { at: Date; summary: DemoSummary | null; error: string | null };

/** When each demo last ran in this school, and how it went. */
export async function lastDemoRuns(schoolId: number): Promise<Partial<Record<DemoStep, DemoRun>>> {
  const rows = await db.auditLog.findMany({ where: { schoolId, action: "DEMO_FILL", entity: "Demo" }, orderBy: { createdAt: "desc" }, take: 200, select: { entityId: true, createdAt: true, after: true } });
  const out: Partial<Record<DemoStep, DemoRun>> = {};
  for (const r of rows) {
    const step = DEMO_STEPS.find((s) => s === r.entityId);
    if (!step || out[step]) continue;
    const after = (r.after ?? {}) as { result?: DemoSummary; error?: string };
    out[step] = { at: r.createdAt, summary: after.result ?? null, error: after.error ?? null };
  }
  return out;
}
