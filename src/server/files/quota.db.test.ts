// npm run test:db — the storage limit (T18.2): the plan's storageMb against the school's registered
// files (the trash counts); no plan / no limit → never full; the admins' bell once at 80% and once
// at 100% (again after the limit changes).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { MB } from "./quota-rules";
import { mayUpload, runStorageAlerts, storageUse } from "./quota";

const run = Date.now().toString(36);
const day = 86_400_000;
let S: number;
let planId: number;
let admin: number;
const sdb = () => forSchool(S);
const file = (n: number, bytes: number, deletedAt: Date | null = null) =>
  db.storedFile.create({ data: { schoolId: S, key: `schools/${S}/q-${run}-${n}.webp`, kind: "other", bytes, contentType: "image/webp", deletedAt } });
const bells = () => db.notification.findMany({ where: { schoolId: S, kind: "storage.alert" }, select: { userId: true, refKey: true }, orderBy: { id: "asc" } });

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `qt-${run}`, nameBn: "সীমা স্কুল", nameEn: "Quota School", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `qt-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  await db.user.create({ data: { schoolId: S, email: `qt-t-${run}@x.test`, roles: { create: [{ role: "TEACHER" }] } } });
  planId = (await db.plan.create({ data: { name: `Quota ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, storageMb: 10, features: [] } })).id;
}, 60_000);

afterAll(async () => {
  await db.notification.deleteMany({ where: { schoolId: S } });
  await db.storedFile.deleteMany({ where: { schoolId: S } });
  await db.subscription.deleteMany({ where: { schoolId: S } });
  await db.userRole.deleteMany({ where: { user: { schoolId: S } } });
  await db.user.deleteMany({ where: { schoolId: S } });
  await db.school.delete({ where: { id: S } });
  await db.plan.delete({ where: { id: planId } });
});

describe("the storage limit (T18.2)", () => {
  it("no running subscription → no limit, uploads allowed", async () => {
    await file(1, 20 * MB);
    const u = await storageUse(sdb());
    expect([u.level, u.limitMb, u.used]).toEqual(["none", null, 20 * MB]);
    expect(await mayUpload(sdb())).toBe(true);
    expect(await runStorageAlerts(new Date(), [S])).toEqual({ schools: [] });
    await db.storedFile.deleteMany({ where: { schoolId: S } });
  });

  it("the plan's 10 MB: 7 MB ok; 8 MB (trash included) warns once; full refuses and warns once more", async () => {
    await db.subscription.create({ data: { schoolId: S, planId, status: "ACTIVE", startsAt: new Date(Date.now() - day), endsAt: new Date(Date.now() + 30 * day) } });
    await file(2, 7 * MB);
    expect((await storageUse(sdb())).level).toBe("ok");
    expect(await runStorageAlerts(new Date(), [S])).toEqual({ schools: [] });

    await file(3, 1 * MB, new Date()); // in the trash: still takes space
    const u = await storageUse(sdb());
    expect([u.level, u.used, u.trash, u.limitMb]).toEqual(["warn", 8 * MB, 1 * MB, 10]);
    expect(await mayUpload(sdb())).toBe(true);
    await runStorageAlerts(new Date(), [S]);
    await runStorageAlerts(new Date(), [S]); // twice a day: still once
    expect(await bells()).toEqual([{ userId: admin, refKey: "storage:10:80" }]); // the admin only, not the teacher

    await file(4, 2 * MB);
    expect((await storageUse(sdb())).level).toBe("full");
    expect(await mayUpload(sdb())).toBe(false);
    await runStorageAlerts(new Date(), [S]);
    expect((await bells()).map((b) => b.refKey)).toEqual(["storage:10:80", "storage:10:100"]);
  });

  it("a bigger limit lifts the stop; no limit (empty) never stops", async () => {
    await db.plan.update({ where: { id: planId }, data: { storageMb: 100 } });
    expect([(await storageUse(sdb())).level, await mayUpload(sdb())]).toEqual(["ok", true]);
    await db.plan.update({ where: { id: planId }, data: { storageMb: null } });
    expect((await storageUse(sdb())).level).toBe("none");
  });
});
