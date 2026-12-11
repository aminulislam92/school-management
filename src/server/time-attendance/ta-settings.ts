// Time attendance's settings for a school (T23.1): read (the defaults until saved) and saved, with
// what changed in the audit log; which staff work which shift. Always through `sdb`.
import "server-only";
import type { Shift } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { dropAllTemplates } from "./bio-sync";
import { DEFAULT_STAFF_METHODS, DEFAULT_STUDENT_METHODS, DEFAULT_TA, methodsOf, type TaSettings } from "./ta-rules";

export async function taSettings(sdb: SchoolDb): Promise<TaSettings & { saved: boolean }> {
  const s = await sdb.timeAttendanceSetting.findFirst();
  if (!s) return { ...DEFAULT_TA, saved: false };
  return {
    morningStart: s.morningStart, morningEnd: s.morningEnd, dayStart: s.dayStart, dayEnd: s.dayEnd,
    graceMinutes: s.graceMinutes, halfDayAfterMinutes: s.halfDayAfterMinutes, earlyLeaveMinutes: s.earlyLeaveMinutes, lateToAbsent: s.lateToAbsent, exitAfterMinutes: s.exitAfterMinutes,
    studentMorningLate: s.studentMorningLate, studentDayLate: s.studentDayLate,
    staffMethods: methodsOf(s.staffMethods, DEFAULT_STAFF_METHODS), studentMethods: methodsOf(s.studentMethods, DEFAULT_STUDENT_METHODS),
    smsArrival: s.smsArrival, smsDeparture: s.smsDeparture, bioSync: s.bioSync, saved: true,
  };
}

/** What the audit log keeps: the settings only (not "saved"), the ways to punch as words. */
const shown = (s: TaSettings) => {
  const out: Record<string, string | number | boolean> = {};
  for (const k of Object.keys(DEFAULT_TA) as (keyof TaSettings)[]) {
    const v = s[k];
    out[k] = Array.isArray(v) ? v.join(", ") : v;
  }
  return out;
};

export async function saveTaSettings(sdb: SchoolDb, schoolId: number, input: TaSettings, actorId: number) {
  const before = await taSettings(sdb);
  await sdb.$transaction(async (tx) => {
    const row = await tx.timeAttendanceSetting.findFirst({ select: { id: true } });
    if (row) await tx.timeAttendanceSetting.update({ where: { id: row.id }, data: input });
    else await tx.timeAttendanceSetting.create({ data: { schoolId, ...input } });
    await audit(tx, { schoolId, userId: actorId, action: row ? "UPDATE" : "CREATE", entity: "TimeAttendanceSetting", entityId: schoolId, before: row ? shown(before) : undefined, after: shown(input) });
  });
  // T23.4: the sync turned off — none kept any more (what the machines have stays on them)
  if (!input.bioSync) await dropAllTemplates(sdb, schoolId, actorId);
}

/** The active staff and their shift, by name. */
export function staffShifts(sdb: SchoolDb) {
  return sdb.staff.findMany({ where: { isActive: true }, orderBy: [{ category: "asc" }, { nameEn: "asc" }], select: { id: true, nameBn: true, nameEn: true, designation: true, dutyShift: true } });
}

/** Changes the shifts that differ (only this school's staff: the ids are read through sdb); how many changed. */
export async function saveStaffShifts(sdb: SchoolDb, schoolId: number, wanted: Map<number, Shift>, actorId: number) {
  const staff = await sdb.staff.findMany({ where: { id: { in: [...wanted.keys()] } }, select: { id: true, nameBn: true, nameEn: true, dutyShift: true } });
  const changes = staff.filter((s) => wanted.get(s.id) !== s.dutyShift);
  if (!changes.length) return 0;
  await sdb.$transaction(async (tx) => {
    for (const s of changes) await tx.staff.updateMany({ where: { id: s.id }, data: { dutyShift: wanted.get(s.id)! } });
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "StaffShift", entityId: schoolId,
      before: Object.fromEntries(changes.map((s) => [s.nameBn || s.nameEn, s.dutyShift])),
      after: Object.fromEntries(changes.map((s) => [s.nameBn || s.nameEn, wanted.get(s.id)!])),
    });
  });
  return changes.length;
}
