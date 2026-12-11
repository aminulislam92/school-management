// npm run test:db — the demo reset's schedule (T22.6): saved only for a demo school; the warning in
// the last 10 minutes; a due reset runs once (taken, the next time moved on, not again at once),
// never while another run has it; a failed one on the super admin's bell (and told) until seen.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { failedDemoResets, resetSoon, runDueDemoResets, saveDemoSchedule, seenDemoAlert } from "./demo-schedule";

const run = Date.now().toString(36);
let D: number; // demo, with an admin
let F: number; // demo, no admin: its refill can't start
let N: number; // normal
let A: number; // the super admin who saves
const NOW = new Date("2026-12-11T09:00:00Z"); // 15:00 Dhaka
const told: number[] = [];
const tell = async (schoolId: number) => void told.push(schoolId);
const input = { isOn: true, mode: "DAILY" as const, time: "03:30", everyHours: 12, weekday: 5, steps: null };

beforeAll(async () => {
  const school = (code: string, isDemo: boolean) => db.school.create({ data: { code, nameBn: code, nameEn: code, levels: [], isDemo } }).then((s) => s.id);
  D = await school(`sd-${run}`, true);
  F = await school(`sf-${run}`, true);
  N = await school(`sn-${run}`, false);
  await db.user.create({ data: { schoolId: D, email: `sd-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } });
  A = (await db.user.create({ data: { schoolId: null, email: `sa-${run}@x.test` } })).id;
});

afterAll(async () => {
  const where = { schoolId: { in: [D, F, N] } };
  await db.demoSchedule.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where: { OR: [where, { id: A }] } });
  await db.school.deleteMany({ where: { id: { in: [D, F, N] } } });
});

describe("the demo reset's schedule (T22.6)", () => {
  it("only a demo school; the next time; the 10-minute warning", async () => {
    expect(await saveDemoSchedule(N, input, A, NOW)).toEqual({ ok: false, error: "notDemo" });
    const r = await saveDemoSchedule(D, input, A, NOW);
    expect(r).toEqual({ ok: true, nextRunAt: new Date("2026-12-11T21:30:00Z") }); // 03:30 Dhaka
    expect(await resetSoon(D, NOW)).toBeNull();
    expect(await resetSoon(D, new Date("2026-12-11T21:25:00Z"))).toEqual({ minutes: 5 });
    expect(await saveDemoSchedule(D, { ...input, isOn: false }, A, NOW)).toEqual({ ok: true, nextRunAt: null });
    expect(await resetSoon(D, new Date("2026-12-11T21:25:00Z"))).toBeNull();
  });

  it("a due reset runs once and moves on; not while another run has it", async () => {
    await saveDemoSchedule(D, { ...input, steps: ["popups"] }, A, NOW);
    await db.demoSchedule.update({ where: { schoolId: D }, data: { nextRunAt: new Date(NOW.getTime() - 60_000), steps: [], runningSince: NOW } });
    expect(await runDueDemoResets(NOW, tell)).toEqual([]); // another run has it
    await db.demoSchedule.update({ where: { schoolId: D }, data: { runningSince: null } });
    const done = await runDueDemoResets(NOW, tell);
    expect(done).toMatchObject([{ schoolId: D, ok: true }]);
    const s = await db.demoSchedule.findUniqueOrThrow({ where: { schoolId: D } });
    expect([s.runningSince, s.lastOk]).toEqual([null, true]);
    expect(s.nextRunAt!.getTime()).toBeGreaterThan(Date.now());
    expect(await runDueDemoResets(NOW, tell)).toEqual([]); // not again
    expect(await db.auditLog.count({ where: { schoolId: D, action: "DEMO_RESET" } })).toBe(1);
  });

  it("a failed reset: told, on the bell until seen", async () => {
    await saveDemoSchedule(F, input, A, NOW);
    await db.demoSchedule.update({ where: { schoolId: F }, data: { nextRunAt: new Date(NOW.getTime() - 60_000) } });
    const done = await runDueDemoResets(NOW, tell);
    expect(done).toMatchObject([{ schoolId: F, ok: false }]);
    expect(told).toEqual([F]);
    expect((await failedDemoResets()).map((f) => f.schoolId)).toContain(F);
    await seenDemoAlert(F, new Date(Date.now() + 1000));
    expect((await failedDemoResets()).map((f) => f.schoolId)).not.toContain(F);
  });

  it("a school no longer a demo: its schedule never runs", async () => {
    await saveDemoSchedule(D, input, A, NOW);
    await db.demoSchedule.update({ where: { schoolId: D }, data: { nextRunAt: new Date(NOW.getTime() - 60_000) } });
    await db.school.update({ where: { id: D }, data: { isDemo: false } });
    expect(await runDueDemoResets(NOW, tell)).toEqual([]);
  });
});
