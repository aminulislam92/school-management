// The storage limit (T18.2): what a school keeps (every registered file, the trash included — a
// file in the trash still takes space until it is purged, T18.4) against its plan's storageMb.
// Full: nothing new may be uploaded (the upload route answers "storageFull"); public forms
// (admission applications) are never stopped. The admins hear once at 80% and once at 100% of each
// limit (the upload route after an upload, and the daily job /api/cron/storage).
import "server-only";
import { db } from "@/lib/db";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { notify } from "@/server/notifications/notify";
import { currentSubscription } from "@/server/services/subscription-state";
import { alertStep, MB, storageState } from "./quota-rules";

/** The running plan's limit in MB; no plan or no limit → null. */
async function limitMb(sdb: SchoolDb, now: Date) {
  const subs = await sdb.subscription.findMany({ where: { status: { not: "CANCELLED" } }, select: { id: true, status: true, startsAt: true, endsAt: true, graceEndsAt: true, plan: { select: { storageMb: true } } } });
  return currentSubscription(subs, now).current?.plan.storageMb ?? null;
}

/** A school's storage now: used bytes (and the trash's share), the limit, where it stands. */
export async function storageUse(sdb: SchoolDb, now = new Date()) {
  const [all, trash, limit] = await Promise.all([
    sdb.storedFile.aggregate({ _sum: { bytes: true } }),
    sdb.storedFile.aggregate({ where: { deletedAt: { not: null } }, _sum: { bytes: true } }),
    limitMb(sdb, now),
  ]);
  const used = all._sum.bytes ?? 0;
  return { used, trash: trash._sum.bytes ?? 0, limitMb: limit, ...storageState(used, limit) };
}

/** May this school upload now? (Full: no.) */
export async function mayUpload(sdb: SchoolDb, now = new Date()) {
  return (await storageUse(sdb, now)).level !== "full";
}

/** The admins' bell at 80% and 100% — once per step and limit (a raised limit can warn again). */
export async function storageAlert(sdb: SchoolDb, schoolId: number, now = new Date()) {
  const u = await storageUse(sdb, now);
  const step = alertStep(u.share);
  if (!step || u.limitMb === null) return 0;
  return notify(sdb, {
    schoolId, to: { permission: "settings.manage" }, kind: "storage.alert",
    params: { step, used: Math.round(u.used / MB), limit: u.limitMb }, link: "/admin", refKey: `storage:${u.limitMb}:${step}`, at: now,
  });
}

/** The daily job: every active school (a limit lowered by the super admin warns too). */
export async function runStorageAlerts(now = new Date(), only?: readonly number[]) {
  const schools = await db.school.findMany({ where: { status: "ACTIVE", ...(only ? { id: { in: [...only] } } : {}) }, select: { id: true, code: true } });
  const report: { school: string; told: number }[] = [];
  for (const s of schools) {
    const told = await storageAlert(forSchool(s.id), s.id, now);
    if (told) report.push({ school: s.code, told });
  }
  return { schools: report };
}
