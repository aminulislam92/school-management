// npm run test:db — maintenance mode (T7.10): the super admin's switch, saved, read back (what
// /api/maintenance/state hands the proxy) and logged. The switch is put back as it was.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { maintenanceSetting, saveMaintenance } from "./maintenance";

const run = Date.now().toString(36);
let actor: number;
let kept: Awaited<ReturnType<typeof maintenanceSetting>>;

beforeAll(async () => {
  actor = (await db.user.create({ data: { email: `mt-${run}@x.test` } })).id;
  kept = await maintenanceSetting();
});
afterAll(async () => {
  await db.platformSetting.updateMany({ where: { id: 1 }, data: { maintenanceOn: kept.on, maintenanceNote: kept.note, maintenanceUntil: kept.until } });
  await db.auditLog.deleteMany({ where: { userId: actor } });
  await db.user.delete({ where: { id: actor } });
  await db.$disconnect();
});

describe("maintenance switch", () => {
  it("on with a note and an end, off again; each change logged", async () => {
    const until = new Date(Date.now() + 3600_000);
    await saveMaintenance({ on: true, note: "নতুন আপডেট", until }, actor);
    expect(await maintenanceSetting()).toEqual({ on: true, note: "নতুন আপডেট", until });

    await saveMaintenance({ on: false, note: null, until: null }, actor);
    expect(await maintenanceSetting()).toEqual({ on: false, note: null, until: null });

    const actions = (await db.auditLog.findMany({ where: { userId: actor, entity: "PlatformSetting" }, orderBy: { id: "asc" } })).map((l) => l.action);
    expect(actions).toEqual(["MAINTENANCE_ON", "MAINTENANCE_OFF"]);
  });
});
