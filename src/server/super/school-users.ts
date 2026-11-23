// The super admin and a school's logins (T6.15), on /super/schools/[id]/users: switch a login
// off/on and give a temporary password (the school's own functions, users.ts), log someone out
// everywhere, fix a login's email/phone, add an admin, give or take the admin role (never the
// last active admin). Always with `forSchool(id)`: only that school's users are found. Logged in
// the school's audit log under the platform (the actor belongs to no school), and the school's
// admins get a bell notification — nothing is done behind the school's back.
import "server-only";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { normalizeBdPhone } from "@/lib/bangla";
import { audit } from "@/server/audit";
import { hashPassword } from "@/server/auth/password";
import { STAFF_ROLES } from "@/server/auth/permissions";
import type { SchoolDb } from "@/server/db/school-db";
import { notify } from "@/server/notifications/notify";
import { leavesNoAdmin } from "@/server/services/admin-guard";
import { activeAdminIds, type UsersResult } from "@/server/users/users";
import { cleanDisplayName, cleanEmail, isEmail } from "./profile-schema";
import { generateTempPassword } from "./schools";

export type PlatformChange = "reset" | "off" | "on" | "logout" | "admin" | "unadmin" | "login" | "added";
const fail = (error: string) => ({ ok: false as const, error });

/** A login's name for messages: the person behind it, else its name, email or phone. */
export async function whoIs(sdb: SchoolDb, userId: number): Promise<string> {
  const u = await sdb.user.findUnique({ where: { id: userId }, select: { displayName: true, email: true, phone: true, username: true, staff: { select: { nameBn: true, nameEn: true } }, student: { select: { nameBn: true } }, guardian: { select: { name: true } } } });
  if (!u) return "—";
  return u.staff?.nameBn || u.staff?.nameEn || u.student?.nameBn || u.guardian?.name || u.displayName || u.email || u.phone || u.username || "—";
}

/** The school's admins hear about it (bell; their group can't be switched off). */
export async function tellSchoolAdmins(sdb: SchoolDb, schoolId: number, userId: number, what: PlatformChange) {
  const name = await whoIs(sdb, userId);
  await notify(sdb, { schoolId, to: { permission: "user.manage" }, kind: "platform.userChanged", params: { name, what }, link: "/admin/users" });
}

/** Logged out on every device (the cookie's version moves on); the login stays as it is. */
export async function logoutEverywhere(sdb: SchoolDb, schoolId: number, userId: number, actorId: number): Promise<UsersResult> {
  const u = await sdb.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!u) return fail("notFound");
  await sdb.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
    await tx.auditLog.create({ data: { schoolId, userId: actorId, action: "LOGOUT_ALL", entity: "User", entityId: String(userId), after: { by: "platform" } } });
  });
  return { ok: true };
}

/** Give or take the admin role. Only staff logins; never the last active admin. Logged out after (new powers). */
export async function setAdminRole(sdb: SchoolDb, schoolId: number, userId: number, admin: boolean, actorId: number): Promise<UsersResult> {
  const u = await sdb.user.findUnique({ where: { id: userId }, select: { isActive: true, roles: { select: { role: true } } } });
  if (!u) return fail("notFound");
  const roles = u.roles.map((r) => r.role);
  if (roles.includes("ADMIN") === admin) return { ok: true };
  if (!roles.some((r) => (STAFF_ROLES as readonly Role[]).includes(r))) return fail("notStaff");
  const next = admin ? [...roles, "ADMIN" as Role] : roles.filter((r) => r !== "ADMIN");
  if (!admin && leavesNoAdmin(await activeAdminIds(sdb), { userId, roles: next })) return fail("lastAdmin");
  if (!admin && next.length === 0) return fail("noRoleLeft");
  await sdb.$transaction(async (tx) => {
    if (admin) await tx.userRole.create({ data: { userId, role: "ADMIN" } });
    else await tx.userRole.deleteMany({ where: { userId, role: "ADMIN" } });
    await tx.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "User", entityId: userId, before: { roles: roles.join(", ") }, after: { roles: next.join(", ") } });
  });
  return { ok: true };
}

/** Fix the email/phone someone logs in with (unique in the school). Empty = none; at least one stays. */
export async function editLogin(sdb: SchoolDb, schoolId: number, userId: number, input: { email: string; phone: string }, actorId: number): Promise<UsersResult> {
  const u = await sdb.user.findUnique({ where: { id: userId }, select: { email: true, phone: true, username: true } });
  if (!u) return fail("notFound");
  const email = input.email.trim() ? cleanEmail(input.email) : null;
  if (email && !isEmail(email)) return fail("email");
  const phone = input.phone.trim() ? normalizeBdPhone(input.phone) : null;
  if (input.phone.trim() && !phone) return fail("phone");
  if (!email && !phone && !u.username) return fail("required");
  const clash = await sdb.user.findFirst({ where: { id: { not: userId }, OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])] }, select: { id: true } });
  if (clash) return fail("taken");
  if (email === u.email && phone === u.phone) return { ok: true };
  await sdb.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { email, phone } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "User", entityId: userId, before: { email: u.email, phone: u.phone }, after: { email, phone } });
  });
  return { ok: true };
}

/** A new admin login (for a school whose only admin is gone): a name, email and/or phone, a temporary password shown once. */
export async function addSchoolAdmin(sdb: SchoolDb, schoolId: number, input: { name: string; email: string; phone: string }, actorId: number): Promise<UsersResult<{ tempPassword: string; userId: number }>> {
  const name = cleanDisplayName(input.name);
  if (!name.ok || !name.value) return fail("name");
  const email = input.email.trim() ? cleanEmail(input.email) : null;
  if (email && !isEmail(email)) return fail("email");
  const phone = input.phone.trim() ? normalizeBdPhone(input.phone) : null;
  if (input.phone.trim() && !phone) return fail("phone");
  if (!email && !phone) return fail("required");
  if (await sdb.user.findFirst({ where: { OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])] }, select: { id: true } })) return fail("taken");
  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  const userId = await sdb.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { schoolId, displayName: name.value, email, phone, passwordHash, mustChangePassword: true, roles: { create: [{ role: "ADMIN" }] } }, select: { id: true } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "User", entityId: u.id, after: { displayName: name.value, email, phone, roles: "ADMIN", by: "platform" } });
    return u.id;
  });
  return { ok: true, tempPassword, userId };
}

/** Every school: who is this email / phone / login name? (support calls). Plain db, the super admin only. */
export async function findUsersEverywhere(rawQ: string) {
  const q = rawQ.trim().slice(0, 80);
  if (q.length < 3) return [];
  const phone = normalizeBdPhone(q);
  return db.user.findMany({
    where: { schoolId: { not: null }, OR: [...(phone ? [{ phone }] : []), { email: { contains: q.toLowerCase() } }, { username: q }, { displayName: { contains: q } }, { staff: { OR: [{ nameEn: { contains: q } }, { nameBn: { contains: q } }] } }] },
    orderBy: { id: "asc" },
    take: 50,
    select: {
      id: true, email: true, phone: true, username: true, displayName: true, isActive: true, lastLoginAt: true,
      roles: { select: { role: true } },
      staff: { select: { nameBn: true, nameEn: true } },
      student: { select: { nameBn: true } },
      guardian: { select: { name: true } },
      school: { select: { id: true, nameBn: true, code: true } },
    },
  });
}
