// Every login in a school — staff, students, guardians — in one place (US-1.4, 1.5):
// switch a login off/on, and give someone a new temporary password.
// Always called with `sdb`: another school's users are simply not found.
import "server-only";
import type { Prisma } from "@prisma/client";
import { normalizeBdPhone } from "@/lib/bangla";
import { audit } from "@/server/audit";
import { STAFF_ROLES } from "@/server/auth/permissions";
import { hashPassword } from "@/server/auth/password";
import type { SchoolDb } from "@/server/db/school-db";
import { leavesNoAdmin } from "@/server/services/admin-guard";
import { generateTempPassword } from "@/server/super/schools";

export const USER_KINDS = ["all", "admin", "staff", "librarian", "student", "guardian"] as const;
export const USER_STATUSES = ["active", "inactive", "all"] as const;
export const USERS_PAGE_SIZE = 25;
export type UserFilter = { q: string; kind: (typeof USER_KINDS)[number]; status: (typeof USER_STATUSES)[number]; page: number };

export function parseUserFilter(params: Record<string, string | string[] | undefined>): UserFilter {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const kind = one(params.kind);
  const status = one(params.status);
  const page = Number(one(params.page));
  return {
    q: one(params.q).trim().slice(0, 60),
    kind: (USER_KINDS as readonly string[]).includes(kind) ? (kind as UserFilter["kind"]) : "all",
    status: (USER_STATUSES as readonly string[]).includes(status) ? (status as UserFilter["status"]) : "active",
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

const KIND_WHERE: Record<UserFilter["kind"], Prisma.UserWhereInput> = {
  all: {},
  admin: { roles: { some: { role: "ADMIN" } } },
  staff: { roles: { some: { role: { in: [...STAFF_ROLES] } } } },
  librarian: { roles: { some: { role: "LIBRARIAN" } } }, // T16.0
  student: { roles: { some: { role: "STUDENT" } } },
  guardian: { roles: { some: { role: "GUARDIAN" } } },
};

export async function listUsers(sdb: SchoolDb, f: UserFilter) {
  const q = f.q;
  const phone = normalizeBdPhone(q);
  const search: Prisma.UserWhereInput = !q
    ? {}
    : {
        OR: [
          ...(phone ? [{ phone }] : []),
          { email: { contains: q.toLowerCase() } },
          { username: { contains: q } },
          { staff: { OR: [{ nameEn: { contains: q } }, { nameBn: { contains: q } }] } },
          { student: { OR: [{ nameEn: { contains: q } }, { nameBn: { contains: q } }, { studentCode: q }] } },
          { guardian: { name: { contains: q } } },
        ],
      };
  const where: Prisma.UserWhereInput = {
    AND: [KIND_WHERE[f.kind], f.status === "all" ? {} : { isActive: f.status === "active" }, search],
  };
  const total = await sdb.user.count({ where });
  const pages = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));
  const page = Math.min(f.page, pages);
  const rows = await sdb.user.findMany({
    where,
    orderBy: [{ isActive: "desc" }, { id: "asc" }],
    skip: (page - 1) * USERS_PAGE_SIZE,
    take: USERS_PAGE_SIZE,
    select: {
      id: true, email: true, phone: true, username: true, displayName: true, isActive: true, lastLoginAt: true, mustChangePassword: true, lockedUntil: true,
      passwordHash: true,
      roles: { select: { role: true } },
      staff: { select: { id: true, nameBn: true, nameEn: true } },
      student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true } },
      guardian: { select: { id: true, name: true } },
    },
  });
  // Never send the hash to a page; only whether there is one.
  return { rows: rows.map(({ passwordHash, ...u }) => ({ ...u, hasPassword: !!passwordHash, roles: u.roles.map((r) => r.role) })), total, page, pages };
}

export type UsersResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });

export const activeAdminIds = async (sdb: SchoolDb) =>
  (await sdb.user.findMany({ where: { isActive: true, roles: { some: { role: "ADMIN" } } }, select: { id: true } })).map((u) => u.id);

/** Switches a login off (logged out everywhere at once) or back on. The person's records stay. */
export async function setUserActive(sdb: SchoolDb, schoolId: number, userId: number, active: boolean, actorUserId: number): Promise<UsersResult> {
  const u = await sdb.user.findUnique({ where: { id: userId }, select: { isActive: true } });
  if (!u) return fail("notFound");
  if (u.isActive === active) return { ok: true };
  if (!active && userId === actorUserId) return fail("self");
  if (!active && leavesNoAdmin(await activeAdminIds(sdb), { userId, active: false })) return fail("lastAdmin");
  await sdb.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { isActive: active, ...(active ? {} : { sessionVersion: { increment: 1 } }) } });
    await audit(tx, { schoolId, userId: actorUserId, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "User", entityId: userId, before: { isActive: !active }, after: { isActive: active } });
  });
  return { ok: true };
}

/**
 * A new temporary password, shown once: for someone who forgot theirs and has no SMS
 * reset yet, or a student. Also unlocks a locked account and logs out other devices.
 */
export async function adminResetPassword(sdb: SchoolDb, schoolId: number, userId: number, actorUserId: number): Promise<UsersResult<{ tempPassword: string }>> {
  if (userId === actorUserId) return fail("useOwnPage"); // your own: "Change password" (you know the old one)
  const u = await sdb.user.findUnique({ where: { id: userId }, select: { isActive: true, passwordHash: true, roles: { select: { role: true } } } });
  if (!u) return fail("notFound");
  if (!u.isActive) return fail("inactive");
  // Guardians log in with a code sent to their phone (OTP), not a password.
  if (!u.passwordHash && u.roles.every((r) => r.role === "GUARDIAN")) return fail("otpOnly");

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  await sdb.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: true, failedLoginCount: 0, lockedUntil: null, sessionVersion: { increment: 1 } },
    });
    // The password itself is never logged — only that it was reset.
    await audit(tx, { schoolId, userId: actorUserId, action: "PASSWORD_RESET", entity: "User", entityId: userId, after: { by: "admin" } });
  });
  return { ok: true, tempPassword };
}
