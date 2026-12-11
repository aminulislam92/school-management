// The demo reset's schedule (T22.6). Saved by the super admin (a demo school only); the scheduler
// (/api/cron/demo-reset, every 5 minutes) runs the due ones. A due one is taken with
// `runningSince` (two runs of the job never reset one school twice; one stuck an hour is taken
// again); after the reset the next time is counted from now, so a server that was off resets once,
// not once for every missed time. A reset that failed (or a step of it) stays on the super admin's
// bell until seen, and goes by e-mail to the super admins (the platform's SMTP; none set: the bell only).
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { trySendEmail } from "@/server/email/mailer";
import { logReset } from "@/server/super/demo-fill";
import { DEMO_STEPS, isDemoStep, type DemoStep } from "./demo-steps";
import { DEFAULT_SCHEDULE, nextRun, type Mode, type ScheduleInput } from "./demo-schedule-rules";
import { STUCK_MS } from "./demo-schedule-status";

export { failedDemoResets, resetSoon } from "./demo-schedule-status";
import { resetDemoSchool } from "./reset";

const stepsOf = (v: unknown): DemoStep[] | null => (Array.isArray(v) ? v.filter((s): s is DemoStep => typeof s === "string" && isDemoStep(s)) : null);

export async function demoSchedule(schoolId: number) {
  const s = await db.demoSchedule.findUnique({ where: { schoolId } });
  if (!s) return { saved: false as const, ...DEFAULT_SCHEDULE, isOn: false, nextRunAt: null, runningSince: null, lastRunAt: null, lastOk: null, lastNote: null, alertSeenAt: null };
  return { saved: true as const, ...s, mode: s.mode as Mode, steps: stepsOf(s.steps) };
}

export async function saveDemoSchedule(schoolId: number, input: ScheduleInput, actorId: number, now = new Date()): Promise<{ ok: true; nextRunAt: Date | null } | { ok: false; error: "notDemo" }> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { isDemo: true } });
  if (!school?.isDemo) return { ok: false, error: "notDemo" };
  const nextRunAt = input.isOn ? nextRun(input, now) : null;
  // all steps: null (new steps later are in too)
  const data = { isOn: input.isOn, mode: input.mode, time: input.time, everyHours: input.everyHours, weekday: input.weekday, steps: input.steps ?? Prisma.DbNull, nextRunAt };
  await db.$transaction([
    db.demoSchedule.upsert({ where: { schoolId }, create: { schoolId, ...data }, update: data }),
    db.auditLog.create({ data: { schoolId, userId: actorId, action: "DEMO_SCHEDULE", entity: "School", entityId: String(schoolId), after: { on: input.isOn, mode: input.mode, time: input.time, everyHours: input.everyHours, weekday: input.weekday, steps: input.steps ?? "all" } } }),
  ]);
  return { ok: true, nextRunAt };
}

/** The super admin saw the failure (it leaves the bell). */
export async function seenDemoAlert(schoolId: number, now = new Date()) {
  await db.demoSchedule.updateMany({ where: { schoolId }, data: { alertSeenAt: now } });
}

/** The scheduler: every due reset, one school after another. */
export async function runDueDemoResets(now = new Date(), tell: (schoolId: number, note: string) => Promise<void> = tellSuperAdmins) {
  const free = { OR: [{ runningSince: null }, { runningSince: { lt: new Date(now.getTime() - STUCK_MS) } }] };
  const due = await db.demoSchedule.findMany({ where: { isOn: true, nextRunAt: { lte: now }, school: { isDemo: true }, ...free }, orderBy: { nextRunAt: "asc" } });
  const out: { schoolId: number; ok: boolean; note: string }[] = [];
  for (const s of due) {
    const taken = await db.demoSchedule.updateMany({ where: { id: s.id, nextRunAt: s.nextRunAt, ...free }, data: { runningSince: now } });
    if (!taken.count) continue; // another run of the job has it
    let ok = false;
    let note = "";
    try {
      const report = await resetDemoSchool(s.schoolId, stepsOf(s.steps) ?? DEMO_STEPS, now);
      const failed = report.steps.filter((x) => !x.ok).map((x) => `${x.step}: ${x.ok ? "" : x.error}`);
      ok = failed.length === 0;
      note = ok ? `${report.rows} rows, ${report.files} files, ${Math.round(report.ms / 1000)} s` : failed.join("\n");
      await logReset(s.schoolId, null, { report });
    } catch (e) {
      note = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      await logReset(s.schoolId, null, { error: note });
    }
    const after = new Date();
    await db.demoSchedule.update({
      where: { id: s.id },
      data: { runningSince: null, lastRunAt: after, lastOk: ok, lastNote: note, nextRunAt: nextRun({ mode: s.mode as Mode, time: s.time, everyHours: s.everyHours, weekday: s.weekday }, after) },
    });
    if (!ok) await tell(s.schoolId, note);
    out.push({ schoolId: s.schoolId, ok, note });
  }
  return out;
}

/** A failed reset by e-mail to every active super admin with an address (the platform's SMTP). */
async function tellSuperAdmins(schoolId: number, note: string) {
  const [school, admins] = await Promise.all([
    db.school.findUnique({ where: { id: schoolId }, select: { nameBn: true, code: true } }),
    db.user.findMany({ where: { schoolId: null, isActive: true, email: { not: null }, roles: { some: { role: "SUPER_ADMIN" } } }, select: { email: true } }),
  ]);
  const base = process.env.ROOT_DOMAIN ? `https://${process.env.ROOT_DOMAIN}` : "";
  for (const a of admins) {
    await trySendEmail({
      to: a.email!,
      subject: `ডেমো রিসেট হয়নি: ${school?.nameBn ?? schoolId}`,
      text: `ডেমো স্কুল "${school?.nameBn ?? ""}" (${school?.code ?? schoolId})-এর স্বয়ংক্রিয় রিসেট পুরো হয়নি।\n\n${note}\n\nদেখুন: ${base}/super/schools/${schoolId}\n\n— The demo school's automatic reset did not finish.`,
    });
  }
}
