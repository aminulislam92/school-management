// A school's ZKTeco machines (T23.2): listed with whether they are online, added and changed by
// the admin. A serial number belongs to one school on the whole platform (the machine says only
// its serial); another school's is refused without telling whose. Never deleted (their punches
// stay): switched off. Not in a demo school. Always through `sdb`.
import "server-only";
import type { DeviceAudience } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { isDemoSchool } from "@/server/demo/demo-guard";
import { cleanSerial } from "./adms";

/** Seen within this long: online (machines call every few seconds). */
export const ONLINE_MS = 3 * 60_000;
export const AUDIENCES = ["ALL", "STAFF", "STUDENTS"] as const satisfies readonly DeviceAudience[];

export type DeviceInput = { serial: string; name: string; audience: DeviceAudience; isActive: boolean };
export type DeviceValues = { serial: string; name: string; audience: string; isActive: string };

/** The form, every problem at once. */
export function parseDeviceForm(v: DeviceValues): { ok: true; data: DeviceInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const serial = cleanSerial(v.serial);
  if (serial.length < 4) errors.serial = "serial";
  const name = v.name.trim().replace(/\s+/g, " ").slice(0, 60);
  if ([...name].length < 2) errors.name = "name";
  if (!(AUDIENCES as readonly string[]).includes(v.audience)) errors.audience = "audience";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { serial, name, audience: v.audience as DeviceAudience, isActive: v.isActive === "on" } };
}

export async function listDevices(sdb: SchoolDb, now = new Date()) {
  const rows = await sdb.attendanceDevice.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }], select: { id: true, serial: true, name: true, audience: true, isActive: true, lastSeenAt: true, lastIp: true, info: true, userCount: true, fpCount: true, faceCount: true, _count: { select: { users: true, commands: { where: { doneAt: null } } } } } });
  return rows.map(({ _count, ...r }) => ({ ...r, sent: _count.users, waiting: _count.commands, online: !!r.lastSeenAt && now.getTime() - r.lastSeenAt.getTime() < ONLINE_MS }));
}

export type SaveDeviceResult = { ok: true; id: number } | { ok: false; errors: Record<string, string> };

export async function saveDevice(sdb: SchoolDb, schoolId: number, id: number | null, input: DeviceInput, actorId: number): Promise<SaveDeviceResult> {
  if (await isDemoSchool(sdb)) return { ok: false, errors: { form: "demo" } };
  const before = id ? await sdb.attendanceDevice.findFirst({ where: { id }, select: { serial: true, name: true, audience: true, isActive: true } }) : null;
  if (id && !before) return { ok: false, errors: { form: "notFound" } };
  // the serial on the whole platform (plain db: another school's must be seen to be refused)
  const taken = await db.attendanceDevice.findUnique({ where: { serial: input.serial }, select: { id: true } });
  if (taken && taken.id !== id) return { ok: false, errors: { serial: "taken" } };
  const saved = await sdb.$transaction(async (tx) => {
    const row = id ? await tx.attendanceDevice.update({ where: { id }, data: input }) : await tx.attendanceDevice.create({ data: { schoolId, ...input } });
    await audit(tx, { schoolId, userId: actorId, action: id ? "UPDATE" : "CREATE", entity: "AttendanceDevice", entityId: row.id, before: before ?? undefined, after: input });
    return row.id;
  });
  return { ok: true, id: saved };
}
