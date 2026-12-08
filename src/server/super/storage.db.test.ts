// npm run test:db — the platform's storage page (T18.5): each school's used bytes (the trash
// included), its plan's limit and level, unused files (in use nowhere, not in the trash); the
// fullest first; the totals. Other schools in the database are left alone (only ours are checked).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { MB } from "@/server/files/quota-rules";
import { storageBySchool } from "./storage";

const run = Date.now().toString(36);
const day = 86_400_000;
const S: Record<"full" | "half" | "free", number> = { full: 0, half: 0, free: 0 };
let planId: number;
const file = (school: number, name: string, bytes: number, deletedAt: Date | null = null) =>
  db.storedFile.create({ data: { schoolId: school, key: `schools/${school}/${name}-${run}.webp`, kind: "other", bytes, contentType: "image/webp", deletedAt } });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Store ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, storageMb: 10, features: [] } })).id;
  for (const k of ["full", "half", "free"] as const) {
    S[k] = (await db.school.create({ data: { code: `st-${k}-${run}`, nameBn: k, nameEn: k, levels: [] } })).id;
  }
  for (const k of ["full", "half"] as const) {
    await db.subscription.create({ data: { schoolId: S[k], planId, status: "ACTIVE", startsAt: new Date(Date.now() - day), endsAt: new Date(Date.now() + 30 * day) } });
  }
  // full: 9 MB kept + 1 MB in the trash = the 10 MB limit; the logo in use, the rest unused
  const logo = await file(S.full, "logo-aa", 1 * MB);
  await db.school.update({ where: { id: S.full }, data: { logoUrl: logo.key } });
  await file(S.full, "old", 8 * MB);
  await file(S.full, "gone", 1 * MB, new Date());
  await file(S.half, "a", 5 * MB);
  await file(S.free, "a", 50 * MB); // no plan: no limit
}, 60_000);

afterAll(async () => {
  const ids = Object.values(S);
  await db.storedFile.deleteMany({ where: { schoolId: { in: ids } } });
  await db.subscription.deleteMany({ where: { schoolId: { in: ids } } });
  await db.school.deleteMany({ where: { id: { in: ids } } });
  await db.plan.delete({ where: { id: planId } });
});

describe("storageBySchool (T18.5)", () => {
  it("used, trash, unused, the limit and the level; the fullest first", async () => {
    const { schools } = await storageBySchool();
    const ours = schools.filter((s) => Object.values(S).includes(s.id));
    expect(ours.map((s) => [s.id, s.level])).toEqual([[S.full, "full"], [S.half, "ok"], [S.free, "none"]]);
    const full = ours[0];
    expect([full.used, full.trash, full.files, full.limitMb, full.plan]).toEqual([10 * MB, 1 * MB, 3, 10, `Store ${run}`]);
    expect(full.unused).toEqual({ count: 1, bytes: 8 * MB }); // the logo is used; the trash isn't "unused"
    expect(ours[1].share).toBe(0.5);
    expect([ours[2].limitMb, ours[2].plan, ours[2].unused.count]).toEqual([null, null, 1]);
  });

  it("the totals count our schools in (near: warn or full)", async () => {
    const { totals, schools } = await storageBySchool();
    expect(totals.used).toBeGreaterThanOrEqual(65 * MB);
    expect(totals.near).toBe(schools.filter((s) => s.level === "warn" || s.level === "full").length);
    expect(totals.near).toBeGreaterThanOrEqual(1);
  });
});
