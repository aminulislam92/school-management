// Maintenance mode (T7.10), the super admin's switch: one row, PlatformSetting. Plain `db`.
// src/proxy.ts sees a change within ~10 seconds (src/lib/maintenance-state.ts).
import "server-only";
import { db } from "@/lib/db";
import { envMaintenance } from "@/lib/maintenance";
import { audit } from "@/server/audit";
import type { MaintenanceInput } from "./maintenance-schema";

export async function maintenanceSetting(): Promise<MaintenanceInput> {
  const s = await db.platformSetting.findUnique({
    where: { id: 1 },
    select: { maintenanceOn: true, maintenanceNote: true, maintenanceUntil: true },
  });
  return { on: s?.maintenanceOn ?? false, note: s?.maintenanceNote ?? null, until: s?.maintenanceUntil ?? null };
}

/** MAINTENANCE_MODE in this server's .env: on whatever the switch says. */
export const maintenanceFromEnv = () => envMaintenance(process.env.MAINTENANCE_MODE);

export async function saveMaintenance(value: MaintenanceInput, actorId: number): Promise<void> {
  const before = await maintenanceSetting();
  const data = { maintenanceOn: value.on, maintenanceNote: value.note, maintenanceUntil: value.until };
  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
    await audit(tx, {
      schoolId: null,
      userId: actorId,
      action: value.on && !before.on ? "MAINTENANCE_ON" : !value.on && before.on ? "MAINTENANCE_OFF" : "UPDATE",
      entity: "PlatformSetting",
      entityId: 1,
      before: { maintenance: before.on, note: before.note, until: before.until?.toISOString() ?? null },
      after: { maintenance: value.on, note: value.note, until: value.until?.toISOString() ?? null },
    });
  });
}
