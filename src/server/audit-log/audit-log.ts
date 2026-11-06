// The school's audit log (US-10.2, T5.19): who changed what, when, and from what.
// Read-only — nobody can edit or remove a line. Always called with `sdb`: another
// school's lines are never seen. Lines written by the platform for this school (SMS
// credits sold by the super admin) are here too; their user belongs to no school.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { AUDIT_EXPORT_MAX, AUDIT_PAGE_SIZE, auditWhere, type AuditQuery } from "./audit-query";

const userSelect = {
  id: true, schoolId: true, email: true, phone: true, username: true,
  staff: { select: { nameBn: true, nameEn: true } },
  guardian: { select: { name: true } },
  student: { select: { nameBn: true, nameEn: true } },
} as const;

type UserRow = {
  schoolId: number | null; email: string | null; phone: string | null; username: string | null;
  staff: { nameBn: string | null; nameEn: string } | null; guardian: { name: string } | null; student: { nameBn: string; nameEn: string } | null;
};

/** Who did it, in both languages. `platform`: the super admin (no school). null = the system itself. */
export function actorName(u: UserRow | null, schoolId: number) {
  if (!u) return null;
  if (u.schoolId !== schoolId) return { platform: true as const, nameBn: "", nameEn: "" };
  const contact = u.email || u.phone || u.username || "";
  if (u.staff) return { platform: false as const, nameBn: u.staff.nameBn || u.staff.nameEn, nameEn: u.staff.nameEn };
  if (u.student) return { platform: false as const, nameBn: u.student.nameBn, nameEn: u.student.nameEn };
  if (u.guardian) return { platform: false as const, nameBn: u.guardian.name, nameEn: u.guardian.name };
  return { platform: false as const, nameBn: contact, nameEn: contact };
}

const lineSelect = { id: true, action: true, entity: true, entityId: true, before: true, after: true, ip: true, createdAt: true, user: { select: userSelect } } as const;

/** One page of lines, newest first. */
export async function auditLog(sdb: SchoolDb, schoolId: number, q: AuditQuery) {
  const where = auditWhere(q);
  const total = await sdb.auditLog.count({ where });
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const page = Math.min(q.page, pages);
  const rows = await sdb.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * AUDIT_PAGE_SIZE, take: AUDIT_PAGE_SIZE, select: lineSelect });
  return { rows: rows.map((r) => ({ ...r, by: actorName(r.user, schoolId) })), total, page, pages };
}

/** Every line for these filters (newest first), at most AUDIT_EXPORT_MAX; `more` = there were more. */
export async function auditLogAll(sdb: SchoolDb, schoolId: number, q: AuditQuery) {
  const where = auditWhere(q);
  const rows = await sdb.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: AUDIT_EXPORT_MAX + 1, select: lineSelect });
  return { rows: rows.slice(0, AUDIT_EXPORT_MAX).map((r) => ({ ...r, by: actorName(r.user, schoolId) })), more: rows.length > AUDIT_EXPORT_MAX };
}

/** What the filter lists offer: only kinds of change and people that appear in this school's log. */
export async function auditChoices(sdb: SchoolDb, schoolId: number) {
  const [entities, actions, users] = await Promise.all([
    sdb.auditLog.groupBy({ by: ["entity"], orderBy: { entity: "asc" } }),
    sdb.auditLog.groupBy({ by: ["action"], orderBy: { action: "asc" } }),
    sdb.auditLog.groupBy({ by: ["userId"], where: { userId: { not: null } } }),
  ]);
  const ids = users.map((u) => u.userId!).filter(Boolean);
  // A user id from the log: may be a super admin (no school) — read by id with plain names only.
  const people = ids.length ? await sdb.auditLog.findMany({ where: { userId: { in: ids } }, distinct: ["userId"], select: { user: { select: userSelect } } }) : [];
  return {
    entities: entities.map((e) => e.entity),
    actions: actions.map((a) => a.action),
    users: people
      .flatMap((p) => (p.user ? [{ id: p.user.id, by: actorName(p.user, schoolId)! }] : []))
      .sort((a, b) => Number(a.by.platform) - Number(b.by.platform) || a.by.nameEn.localeCompare(b.by.nameEn)),
  };
}
