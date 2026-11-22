// The bell's notifications (T14.1). `notify` writes one row per person told, inside the caller's
// transaction (with the event it tells about: both or neither): to named users and/or everyone of
// the school whose roles have a permission (permissions.ts — "leave.approve" gets leave
// requests), active only, never the one who did it. Row-level limits (a class teacher's own
// section, a guardian's own child) are the caller's: it names those users. The same `refKey`
// reaches a person once; a group the person switched off (T14.6) isn't written. Read with the person's own id only; old rows go after KEEP_DAYS.
import "server-only";
import type { Prisma, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { PERMISSIONS, type Permission } from "@/server/auth/permissions";
import type { SchoolDb } from "@/server/db/school-db";
import { BELL_SIZE, isNotificationKind, KEEP_DAYS, NOTIFICATION_PAGE, type NotificationKind, wants } from "./notification-kinds";

export type Recipients = { userIds?: readonly number[]; permission?: Permission; roles?: readonly Role[]; except?: number | null };
export type NotifyInput = {
  schoolId: number;
  to: Recipients;
  kind: NotificationKind;
  params?: Record<string, string | number>;
  /** a path inside the reader's panel ("/admin/leave/requests") */
  link?: string | null;
  /** one event once per person ("leave:42") */
  refKey?: string | null;
  /** shown from this time (a result published later); default now */
  at?: Date;
};
/** The transaction client a notification is written with (`sdb` or its transaction; a daily job uses forSchool(id)). */
export type NotifyTx = { user: Pick<SchoolDb["user"], "findMany">; notification: Pick<SchoolDb["notification"], "createMany"> };

/**
 * Who is told: the named users (of this school, active) plus everyone whose roles have the
 * permission, minus those who switched this kind's group off (T14.6) when a kind is given.
 */
export async function recipients(tx: NotifyTx, schoolId: number, to: Recipients, kind?: NotificationKind): Promise<number[]> {
  const or: Prisma.UserWhereInput[] = [];
  if (to.userIds?.length) or.push({ id: { in: [...to.userIds] } });
  if (to.permission) or.push({ roles: { some: { role: { in: [...PERMISSIONS[to.permission]] } } } });
  if (to.roles?.length) or.push({ roles: { some: { role: { in: [...to.roles] } } } });
  if (or.length === 0) return [];
  const users = await tx.user.findMany({ where: { schoolId, isActive: true, OR: or }, select: { id: true, notificationsOff: true } });
  return users.filter((u) => u.id !== to.except && (!kind || wants(u.notificationsOff, kind))).map((u) => u.id);
}

/** Tell them. Returns how many rows were written (a repeated refKey writes none). */
export async function notify(tx: NotifyTx, input: NotifyInput): Promise<number> {
  const ids = await recipients(tx, input.schoolId, input.to, input.kind);
  if (ids.length === 0) return 0;
  // The time comes from this server's clock, the same one the bell reads with (a time left to the
  // database engine can be a few ms ahead of Node's clock, so a new row looked "later" for a moment).
  const createdAt = input.at ?? new Date();
  const r = await tx.notification.createMany({
    data: ids.map((userId) => ({
      schoolId: input.schoolId, userId, kind: input.kind, params: input.params ?? undefined,
      link: input.link?.slice(0, 300) ?? null, refKey: input.refKey?.slice(0, 120) ?? null, createdAt,
    })),
    skipDuplicates: true, // the same refKey for the same person: once
  });
  return r.count;
}

const rowSelect = { id: true, kind: true, params: true, link: true, createdAt: true, readAt: true } as const;
const clean = <T extends { kind: string }>(rows: T[]) => rows.filter((r) => isNotificationKind(r.kind)); // a kind no longer known isn't shown

/** The bell: the unread count and the newest few. */
export async function bell(sdb: SchoolDb, userId: number, now = new Date()) {
  const due = { lte: now }; // one set for later (a result's publish time) waits until then
  const [unread, rows] = await Promise.all([
    sdb.notification.count({ where: { userId, readAt: null, createdAt: due } }),
    sdb.notification.findMany({ where: { userId, createdAt: due }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: BELL_SIZE, select: rowSelect }),
  ]);
  return { unread, rows: clean(rows) };
}

/** The full list, newest first, a page at a time; only unread when asked. */
export async function listNotifications(sdb: SchoolDb, userId: number, opts: { page: number; unread?: boolean }, now = new Date()) {
  const where = { userId, createdAt: { lte: now }, ...(opts.unread ? { readAt: null } : {}) };
  const page = Math.max(1, opts.page);
  const [rows, total] = await Promise.all([
    sdb.notification.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * NOTIFICATION_PAGE, take: NOTIFICATION_PAGE, select: rowSelect }),
    sdb.notification.count({ where }),
  ]);
  return { rows: clean(rows), total, pages: Math.max(1, Math.ceil(total / NOTIFICATION_PAGE)) };
}

/** Mark read: some (only the person's own) or all. Returns how many changed. */
export async function markRead(sdb: SchoolDb, userId: number, ids: readonly number[] | "all", now = new Date()) {
  const r = await sdb.notification.updateMany({ where: { userId, readAt: null, createdAt: { lte: now }, ...(ids === "all" ? {} : { id: { in: [...ids] } }) }, data: { readAt: now } });
  return r.count;
}

/** The daily job: rows older than KEEP_DAYS go (every school: plain db). */
export async function purgeOldNotifications(now = new Date()) {
  const r = await db.notification.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) } } });
  return r.count;
}
