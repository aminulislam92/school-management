// Fingers, faces and palms between a school's machines (T23.4; the lines: people-rules.ts). A
// template a machine uploads is kept sealed (secret-box) and sent, exactly as it came, to the
// school's other machines the person is for — never anywhere else. It is never shown,
// downloaded, exported or written to the audit log (only how many). Gone when the person leaves
// or isn't active, and all of them when the school turns the sync off. Through `sdb`.
import "server-only";
import { createHash } from "node:crypto";
import { audit } from "@/server/audit";
import { open as openSecret, seal } from "@/server/crypto/secret-box";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { parseTemplates, templateCommand, type TemplateKind } from "./people-rules";

const hashOf = (kind: string, slotKey: string, fields: unknown, tmp: string) => createHash("sha256").update(`${kind}\n${slotKey}\n${JSON.stringify(fields)}\n${tmp}`).digest("hex");

/** Is the school's sync on (the default, until it turns it off)? */
export async function bioSyncOn(sdb: SchoolDb) {
  return (await sdb.timeAttendanceSetting.findFirst({ select: { bioSync: true } }))?.bioSync ?? true;
}

/** Templates a machine uploaded: kept (new or changed), and noted as on that machine. How many. */
export async function storeTemplates(schoolId: number, deviceId: number, body: string): Promise<number> {
  const sdb = forSchool(schoolId);
  const found = parseTemplates(body);
  if (!found.length || !(await bioSyncOn(sdb))) return 0;
  const ids = await sdb.attendanceIdentity.findMany({ where: { pin: { in: [...new Set(found.map((t) => t.pin))] } }, select: { id: true, pin: true } });
  const idOf = new Map(ids.map((i) => [i.pin, i.id]));
  let n = 0;
  for (const t of found) {
    const identityId = idOf.get(t.pin);
    if (!identityId) continue; // a PIN that is nobody's here
    const hash = hashOf(t.kind, t.slotKey, t.fields, t.tmp);
    const before = await sdb.biometricTemplate.findFirst({ where: { identityId, kind: t.kind, slotKey: t.slotKey }, select: { id: true, hash: true } });
    let templateId = before?.id;
    if (!before) templateId = (await sdb.biometricTemplate.create({ data: { schoolId, identityId, kind: t.kind, slotKey: t.slotKey, what: t.what, fields: t.fields, sealed: seal(t.tmp), hash, sourceDeviceId: deviceId } })).id;
    else if (before.hash !== hash) await sdb.biometricTemplate.updateMany({ where: { id: before.id }, data: { what: t.what, fields: t.fields, sealed: seal(t.tmp), hash, sourceDeviceId: deviceId } });
    else continue;
    // the machine it came from has it
    await sdb.deviceTemplate.upsert({ where: { deviceId_templateId: { deviceId, templateId: templateId! } }, create: { schoolId, deviceId, templateId: templateId!, hash }, update: { hash } });
    n++;
  }
  return n;
}

/** The commands that bring a machine's templates up to date for these PINs (users first: the caller sends those earlier). */
export async function templateCommandsFor(sdb: SchoolDb, schoolId: number, deviceId: number, pins: readonly number[]) {
  if (!pins.length || !(await bioSyncOn(sdb))) return { commands: [] as string[], mark: async () => {} };
  const [templates, has] = await Promise.all([
    sdb.biometricTemplate.findMany({ where: { identity: { pin: { in: [...pins] } } }, orderBy: { id: "asc" }, select: { id: true, kind: true, fields: true, sealed: true, hash: true, identity: { select: { pin: true } } } }),
    sdb.deviceTemplate.findMany({ where: { deviceId }, select: { templateId: true, hash: true } }),
  ]);
  const had = new Map(has.map((h) => [h.templateId, h.hash]));
  const due = templates.filter((t) => had.get(t.id) !== t.hash);
  const commands = due.map((t) => templateCommand({ kind: t.kind as TemplateKind, pin: t.identity.pin, fields: (t.fields as [string, string][]) ?? [], tmp: openSecret(t.sealed) }));
  const mark = async () => {
    for (const t of due) await sdb.deviceTemplate.upsert({ where: { deviceId_templateId: { deviceId, templateId: t.id } }, create: { schoolId, deviceId, templateId: t.id, hash: t.hash }, update: { hash: t.hash } });
  };
  return { commands, mark };
}

/** A person taken off a machine: the machine drops their templates with them. */
export async function forgetOnDevice(sdb: SchoolDb, deviceId: number, pins: readonly number[]) {
  if (pins.length) await sdb.deviceTemplate.deleteMany({ where: { deviceId, template: { identity: { pin: { in: [...pins] } } } } });
}

/** The templates of people who left or aren't active any more. How many went. */
export async function dropLeavers(sdb: SchoolDb): Promise<number> {
  return (await sdb.biometricTemplate.deleteMany({ where: { identity: { OR: [{ staff: { isActive: false } }, { student: { status: { not: "ACTIVE" } } }, { staffId: null, studentId: null }] } } })).count;
}

/** Every kept template of the school (the sync turned off, or asked). Only the count is logged. */
export async function dropAllTemplates(sdb: SchoolDb, schoolId: number, actorId: number | null): Promise<number> {
  const n = (await sdb.biometricTemplate.deleteMany({})).count;
  if (n) await audit(sdb, { schoolId, userId: actorId, action: "DELETE", entity: "BiometricTemplate", entityId: schoolId, after: { templates: n } });
  return n;
}

/** How many templates the school keeps (the settings page says so). */
export const templateCount = (sdb: SchoolDb) => sdb.biometricTemplate.count();
