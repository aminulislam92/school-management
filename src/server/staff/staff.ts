// Teachers and staff (US-4.1) and their login accounts and roles (US-1.4).
// A Staff row is the person (name, designation, phone ...). A User row is their
// login; a staff member without a login is fine (a guard, a cleaner).
// Always called with `sdb`: another school's staff or user is simply not found.
import "server-only";
import { Prisma, type Role } from "@prisma/client";
import { dateOnly, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import { hashPassword } from "@/server/auth/password";
import type { SchoolDb } from "@/server/db/school-db";
import { leavesNoAdmin } from "@/server/services/admin-guard";
import { generateTempPassword } from "@/server/super/schools";
import type { StaffInput, StaffRole } from "./staff-schema";

export type StaffResult<T = object> = ({ ok: true } & T) | { ok: false; errors: Record<string, string> };
const fail = (field: string, code: string) => ({ ok: false as const, errors: { [field]: code } });

const userSelect = { id: true, email: true, phone: true, isActive: true, lastLoginAt: true, mustChangePassword: true, roles: { select: { role: true } } } as const;

// ── Read ───────────────────────────────────────────────────────────────

export type StaffListFilter = { q: string; show: "active" | "inactive" | "all" };

export function listStaff(sdb: SchoolDb, { q, show }: StaffListFilter) {
  const query = q.trim();
  return sdb.staff.findMany({
    where: {
      ...(show === "all" ? {} : { isActive: show === "active" }),
      ...(query ? { OR: [{ nameEn: { contains: query } }, { nameBn: { contains: query } }, { phone: { contains: query.replace(/\D/g, "") || query } }, { designation: { contains: query } }] } : {}),
    },
    orderBy: [{ isActive: "desc" }, { nameEn: "asc" }],
    select: { id: true, nameBn: true, nameEn: true, designation: true, phone: true, photoUrl: true, isActive: true, user: { select: userSelect } },
  });
}

export async function getStaff(sdb: SchoolDb, id: number) {
  const s = await sdb.staff.findUnique({ where: { id }, include: { user: { select: userSelect } } });
  if (!s) return null;
  return { ...s, joiningDate: s.joiningDate ? ymdOf(s.joiningDate) : null, roles: (s.user?.roles.map((r) => r.role) ?? []) as Role[] };
}

const activeAdminIds = async (sdb: SchoolDb) =>
  (await sdb.user.findMany({ where: { isActive: true, roles: { some: { role: "ADMIN" } } }, select: { id: true } })).map((u) => u.id);

// ── Create / edit the person ───────────────────────────────────────────

const data = (i: StaffInput) => ({
  nameBn: i.nameBn, nameEn: i.nameEn, designation: i.designation, phone: i.phone, email: i.email,
  joiningDate: i.joiningDate ? dateOnly(i.joiningDate) : null, qualification: i.qualification, indexNo: i.indexNo,
});

/** Two staff rows with one phone number are almost always the same person added twice. */
async function phoneTaken(sdb: SchoolDb, phone: string, exceptId?: number) {
  return sdb.staff.findFirst({ where: { phone, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { nameEn: true, nameBn: true } });
}

export async function createStaff(sdb: SchoolDb, schoolId: number, input: StaffInput, actorId: number): Promise<StaffResult<{ staffId: number }>> {
  const taken = await phoneTaken(sdb, input.phone);
  if (taken) return fail("phone", `phoneTaken:${taken.nameBn ?? taken.nameEn}`);
  const staffId = await sdb.$transaction(async (tx) => {
    const s = await tx.staff.create({ data: { schoolId, ...data(input) } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "Staff", entityId: s.id, after: { nameEn: input.nameEn, designation: input.designation, phone: input.phone } });
    return s.id;
  });
  return { ok: true, staffId };
}

export async function updateStaff(sdb: SchoolDb, schoolId: number, id: number, input: StaffInput, actorId: number): Promise<StaffResult<{ changed: boolean }>> {
  const old = await sdb.staff.findUnique({ where: { id }, include: { user: { select: { id: true } } } });
  if (!old) return fail("form", "notFound");
  const taken = input.phone !== old.phone && (await phoneTaken(sdb, input.phone, id));
  if (taken) return fail("phone", `phoneTaken:${taken.nameBn ?? taken.nameEn}`);

  const before = { ...data({ ...old, joiningDate: old.joiningDate ? ymdOf(old.joiningDate) : null } as StaffInput) };
  try {
    let changed = false;
    await sdb.$transaction(async (tx) => {
      changed = await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Staff", entityId: id, before, after: data(input) });
      if (!changed) return;
      await tx.staff.update({ where: { id }, data: data(input) });
      // Their login uses the same phone and e-mail.
      if (old.user) await tx.user.update({ where: { id: old.user.id }, data: { phone: input.phone, email: input.email } });
    });
    return { ok: true, changed };
  } catch (e) {
    // Another login in this school (a guardian, another staff member) already uses that phone/e-mail.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return fail(String(e.meta?.target ?? "").includes("email") ? "email" : "phone", "loginTaken");
    }
    throw e;
  }
}

// ── Login account and roles ────────────────────────────────────────────

/**
 * Makes a login for a staff member: they log in with their phone (or e-mail) and a
 * temporary password, shown ONCE to the admin, and must choose their own at first login.
 */
export async function createStaffLogin(sdb: SchoolDb, schoolId: number, staffId: number, roles: StaffRole[], actorId: number): Promise<StaffResult<{ tempPassword: string; phone: string; email: string | null }>> {
  const s = await sdb.staff.findUnique({ where: { id: staffId }, select: { userId: true, phone: true, email: true, isActive: true, nameEn: true } });
  if (!s) return fail("form", "notFound");
  if (s.userId) return fail("form", "hasLogin");
  if (!s.isActive) return fail("form", "inactive");
  if (roles.length === 0) return fail("roles", "noRole");

  const clash = await sdb.user.findFirst({ where: { OR: [{ phone: s.phone }, ...(s.email ? [{ email: s.email }] : [])] }, select: { id: true } });
  if (clash) return fail("form", "loginTaken");

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  try {
    await sdb.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { schoolId, phone: s.phone, email: s.email, passwordHash, mustChangePassword: true, roles: { create: roles.map((role) => ({ role })) } },
      });
      await tx.staff.update({ where: { id: staffId }, data: { userId: u.id } });
      await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "User", entityId: u.id, after: { staff: s.nameEn, roles, login: s.phone } });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail("form", "loginTaken");
    throw e;
  }
  return { ok: true, tempPassword, phone: s.phone, email: s.email };
}

export async function setStaffRoles(sdb: SchoolDb, schoolId: number, staffId: number, roles: StaffRole[], actorUserId: number): Promise<StaffResult<{ changed: boolean }>> {
  const s = await sdb.staff.findUnique({ where: { id: staffId }, select: { user: { select: { id: true, roles: { select: { role: true } } } } } });
  if (!s) return fail("form", "notFound");
  if (!s.user) return fail("form", "noLogin");
  if (roles.length === 0) return fail("roles", "noRole");
  const userId = s.user.id;
  const old = s.user.roles.map((r) => r.role);
  // Taking away your own ADMIN would lock you out of this page right away.
  if (userId === actorUserId && old.includes("ADMIN") && !roles.includes("ADMIN")) return fail("roles", "selfAdmin");
  if (leavesNoAdmin(await activeAdminIds(sdb), { userId, roles })) return fail("roles", "lastAdmin");

  const before = [...old].sort();
  const after = [...roles].sort();
  if (before.join() === after.join()) return { ok: true, changed: false };
  await sdb.$transaction(async (tx) => {
    await tx.userRole.deleteMany({ where: { userId, role: { notIn: roles } } });
    await tx.userRole.createMany({ data: roles.filter((r) => !old.includes(r)).map((role) => ({ userId, role })), skipDuplicates: true });
    // Logs them out everywhere (CLAUDE.md), except yourself: you'd be thrown out of the page you're on.
    if (userId !== actorUserId) await tx.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
    await audit(tx, { schoolId, userId: actorUserId, action: "UPDATE", entity: "User", entityId: userId, before: { roles: before }, after: { roles: after } });
  });
  return { ok: true, changed: true };
}

/** Someone leaves (or comes back): the staff row and their login switch off (or on) together. */
export async function setStaffActive(sdb: SchoolDb, schoolId: number, staffId: number, active: boolean, actorUserId: number): Promise<StaffResult> {
  const s = await sdb.staff.findUnique({ where: { id: staffId }, select: { isActive: true, userId: true } });
  if (!s) return fail("form", "notFound");
  if (s.isActive === active) return { ok: true };
  if (!active && s.userId === actorUserId) return fail("form", "self");
  if (!active && s.userId && leavesNoAdmin(await activeAdminIds(sdb), { userId: s.userId, active: false })) return fail("form", "lastAdmin");

  await sdb.$transaction(async (tx) => {
    await tx.staff.update({ where: { id: staffId }, data: { isActive: active } });
    if (s.userId) {
      await tx.user.update({ where: { id: s.userId }, data: { isActive: active, ...(active ? {} : { sessionVersion: { increment: 1 } }) } });
    }
    await audit(tx, { schoolId, userId: actorUserId, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "Staff", entityId: staffId, before: { isActive: !active }, after: { isActive: active } });
  });
  return { ok: true };
}
