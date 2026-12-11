// npm run test:db — filling a demo school from the super admin's page (T22.3): only a demo school;
// as its first admin; the result (or the error) in its audit log, read back as "last run".
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { fillDemoStep, lastDemoRuns } from "./demo-fill";

const run = Date.now().toString(36);
let D: number;
let N: number;
let actor: number;
let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "demo-fill-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_DIR", dir);
  D = (await db.school.create({ data: { code: `df-${run}`, nameBn: "ডেমো", nameEn: "Demo", levels: [], isDemo: true } })).id;
  N = (await db.school.create({ data: { code: `dn-${run}`, nameBn: "আসল", nameEn: "Real", levels: [] } })).id;
  await db.user.create({ data: { schoolId: D, email: `df-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } });
  actor = (await db.user.create({ data: { schoolId: null, email: `dfs-${run}@x.test` } })).id;
}, 60_000);

afterAll(async () => {
  const where = { schoolId: { in: [D, N] } };
  await db.sitePopup.deleteMany({ where });
  await db.storedFile.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where: { OR: [where, { id: actor }] } });
  await db.school.deleteMany({ where: { id: { in: [D, N] } } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("filling a demo school (T22.3)", () => {
  it("a normal school: refused, nothing written", async () => {
    expect(await fillDemoStep(N, "popups", actor)).toEqual({ ok: false, error: "notDemo" });
    expect(await db.sitePopup.count({ where: { schoolId: N } })).toBe(0);
    expect(await fillDemoStep(999_999_999, "popups", actor)).toEqual({ ok: false, error: "notFound" });
  });

  it("a demo: done and logged; again adds nothing; a failing one logged with its error", async () => {
    expect(await fillDemoStep(D, "popups", actor)).toEqual({ ok: true, summary: { popups: 3, pictures: 1 } });
    expect(await fillDemoStep(D, "popups", actor)).toEqual({ ok: true, summary: { popups: 0, pictures: 0 } });
    // no current session: the students demo can't start
    const bad = await fillDemoStep(D, "students", actor);
    expect(bad).toMatchObject({ ok: false, error: "failed" });
    const last = await lastDemoRuns(D);
    expect(last.popups?.summary).toEqual({ popups: 0, pictures: 0 });
    expect(last.students?.error).toMatch(/session/);
    expect(last.finance).toBeUndefined();
    expect(await db.auditLog.count({ where: { schoolId: D, action: "DEMO_FILL", userId: actor } })).toBe(3);
  }, 60_000);
});
