// A demo school's reset (T22.5): back to its starting point, then filled again. Only a school
// marked as a demo school — checked here, inside, before anything is touched — and only its own
// rows: every delete is limited to this school (scopeWhere from tenant-scope.ts, the same rule
// `sdb` uses). Never the whole database, never another school. This is the one place that
// hard-deletes a school's students, invoices and payments (CLAUDE.md: the demo exception).
// 1. wipe (one transaction): the tables in RESET_WIPE in an order that deletes each row before
//    the row it points at; the logins except the admins; the audit log except the school's and
//    the demo's own lines. Everyone still logged in is logged out.
// 2. files: the stored files nothing points at any more (students' photos, vouchers …) are
//    deleted from the storage and the register; the logo, the website's and the staff's stay.
// 3. fill again: the chosen demo steps in order (default: all), each on its own — one that fails
//    is written down and the rest still run.
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { scopeWhere, type ModelName } from "@/server/db/tenant-scope";
import { keysInUse } from "@/server/files/usage";
import { getFileStore } from "@/server/storage";
import { DEMO_STEPS, type DemoStep, type DemoSummary } from "./demo-steps";
import { runDemoStep } from "./registry";
import { selfLinks, wipeOrder } from "./reset-plan";

type Delegate = { deleteMany(args: object): Promise<{ count: number }>; updateMany(args: object): Promise<{ count: number }> };
const delegate = (client: object, model: ModelName) => (client as Record<string, Delegate>)[model[0].toLowerCase() + model.slice(1)];

export type StepOutcome = { step: DemoStep; ok: true; summary: DemoSummary } | { step: DemoStep; ok: false; error: string };
export type ResetReport = { rows: number; files: number; steps: StepOutcome[]; ms: number };

/** Step 1: this school's rows back to its structure. Returns how many rows went. */
export async function wipeDemoSchool(schoolId: number): Promise<number> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { isDemo: true } });
  if (!school?.isDemo) throw new Error("Not a demo school: only a school marked as a demo school can be reset.");
  return db.$transaction(
    async (tx) => {
      const again = await tx.school.findUnique({ where: { id: schoolId }, select: { isDemo: true } });
      if (!again?.isDemo) throw new Error("Not a demo school.");
      let rows = 0;
      for (const s of selfLinks()) await delegate(tx, s.model).updateMany({ where: { ...scopeWhere(s.model, schoolId), [s.fk]: { not: null } }, data: { [s.fk]: null } });
      for (const m of wipeOrder()) rows += (await delegate(tx, m).deleteMany({ where: scopeWhere(m, schoolId) })).count;
      // the logins: the admins stay (the school's own and the demo's); the others go, kept rows let go of them first
      const gone = { schoolId, roles: { none: { role: "ADMIN" as const } } };
      await tx.staff.updateMany({ where: { schoolId, user: gone }, data: { userId: null } });
      await tx.staffDocument.updateMany({ where: { schoolId, uploadedBy: gone }, data: { uploadedById: null } });
      rows += (await tx.user.deleteMany({ where: gone })).count;
      await tx.user.updateMany({ where: { schoolId }, data: { sessionVersion: { increment: 1 } } }); // everyone logged out
      rows += (await tx.auditLog.deleteMany({ where: { schoolId, entity: { notIn: ["School", "Demo"] } } })).count;
      return rows;
    },
    { timeout: 300_000, maxWait: 30_000 },
  );
}

/** Step 2: the school's stored files nothing points at any more. */
export async function dropUnusedFiles(schoolId: number): Promise<number> {
  const sdb = forSchool(schoolId);
  const used = await keysInUse(sdb);
  const files = await sdb.storedFile.findMany({ select: { key: true } });
  const store = getFileStore();
  let n = 0;
  for (const f of files) {
    if (used.has(f.key) || !f.key.startsWith(`schools/${schoolId}/`)) continue;
    try {
      await store.delete(f.key);
    } catch (e) {
      console.warn(`[demo reset] couldn't delete ${f.key}: ${e instanceof Error ? e.message : e}`);
    }
    await sdb.storedFile.deleteMany({ where: { key: f.key } });
    n++;
  }
  return n;
}

/** The whole reset: wipe, files, fill again. Throws only when nothing could start (not a demo school, no admin). */
export async function resetDemoSchool(schoolId: number, steps: readonly DemoStep[] = DEMO_STEPS, now = new Date()): Promise<ResetReport> {
  const started = Date.now();
  const rows = await wipeDemoSchool(schoolId);
  const files = await dropUnusedFiles(schoolId);
  const admin = await db.user.findFirst({ where: { schoolId, isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("The demo school has no active admin to fill it as.");
  const out: StepOutcome[] = [];
  for (const step of DEMO_STEPS.filter((s) => steps.includes(s))) {
    try {
      out.push({ step, ok: true, summary: await runDemoStep(step, { schoolId, adminId: admin.id, now }) });
    } catch (e) {
      out.push({ step, ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    }
  }
  return { rows, files, steps: out, ms: Date.now() - started };
}
