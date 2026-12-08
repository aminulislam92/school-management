// The platform's file storage (T18.5, SUPER_ADMIN): every school's files against its plan's limit
// (the trash included, as for the upload stop), who is near or at the limit, and how much space
// unused files and the trash take — the space a school could free. Plain `db` (the super admin's
// page); "unused" is looked up per school through its own scoped client (files/usage.ts).
import "server-only";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { storageState, type StorageLevel } from "@/server/files/quota-rules";
import { keysInUse } from "@/server/files/usage";
import { currentSubscription } from "@/server/services/subscription-state";

export type SchoolStorage = {
  id: number; code: string; nameBn: string; nameEn: string; status: string;
  plan: string | null; limitMb: number | null;
  files: number; used: number; trash: number; unused: { count: number; bytes: number };
  level: StorageLevel; share: number;
};

const ORDER: Record<StorageLevel, number> = { full: 0, warn: 1, ok: 2, none: 3 };

/** Every school's storage, the fullest first (by share of the limit; no limit: by size). */
export async function storageBySchool(now = new Date()): Promise<{ schools: SchoolStorage[]; totals: { used: number; trash: number; unused: number; files: number; near: number } }> {
  const [schools, all, trash, subs] = await Promise.all([
    db.school.findMany({ select: { id: true, code: true, nameBn: true, nameEn: true, status: true } }),
    db.storedFile.groupBy({ by: ["schoolId"], _count: { _all: true }, _sum: { bytes: true } }),
    db.storedFile.groupBy({ by: ["schoolId"], where: { deletedAt: { not: null } }, _sum: { bytes: true } }),
    db.subscription.findMany({ where: { status: { not: "CANCELLED" } }, select: { id: true, schoolId: true, status: true, startsAt: true, endsAt: true, graceEndsAt: true, plan: { select: { name: true, storageMb: true } } } }),
  ]);
  const allBy = new Map(all.map((r) => [r.schoolId, { files: r._count._all, bytes: r._sum.bytes ?? 0 }]));
  const trashBy = new Map(trash.map((r) => [r.schoolId, r._sum.bytes ?? 0]));
  const subsBy = new Map<number, typeof subs>();
  for (const s of subs) subsBy.set(s.schoolId, [...(subsBy.get(s.schoolId) ?? []), s]);

  const rows: SchoolStorage[] = [];
  for (const s of schools) {
    const plan = currentSubscription(subsBy.get(s.id) ?? [], now).current?.plan ?? null;
    const a = allBy.get(s.id) ?? { files: 0, bytes: 0 };
    // Unused: files in use nowhere (not in the trash) — only worth asking when the school has files.
    let unused = { count: 0, bytes: 0 };
    if (a.files > 0) {
      const sdb = forSchool(s.id);
      const used = await keysInUse(sdb);
      const kept = await sdb.storedFile.findMany({ where: { deletedAt: null }, select: { key: true, bytes: true } });
      const idle = kept.filter((f) => !used.has(f.key));
      unused = { count: idle.length, bytes: idle.reduce((n, f) => n + f.bytes, 0) };
    }
    const st = storageState(a.bytes, plan?.storageMb ?? null);
    rows.push({ ...s, plan: plan?.name ?? null, limitMb: plan?.storageMb ?? null, files: a.files, used: a.bytes, trash: trashBy.get(s.id) ?? 0, unused, level: st.level, share: st.share });
  }
  rows.sort((x, y) => ORDER[x.level] - ORDER[y.level] || y.share - x.share || y.used - x.used || x.id - y.id);
  return {
    schools: rows,
    totals: {
      used: rows.reduce((n, r) => n + r.used, 0),
      trash: rows.reduce((n, r) => n + r.trash, 0),
      unused: rows.reduce((n, r) => n + r.unused.bytes, 0),
      files: rows.reduce((n, r) => n + r.files, 0),
      near: rows.filter((r) => r.level === "warn" || r.level === "full").length,
    },
  };
}
