"use server";

// The super admin and a school's logins (T6.15). Each action: super.manage; the school from the
// form is checked to exist and only reached through forSchool (its users only). A temporary
// password, a new admin, the admin role and a login's email/phone need the password again
// (reauth.ts, 10 minutes). The school's admins are told by the bell.
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import type { RowActionState } from "@/server/academic/class-actions";
import { assertPermission } from "@/server/auth/dal";
import { forSchool } from "@/server/db/school-db";
import type { ResetState } from "@/server/users/users-actions";
import { adminResetPassword, setUserActive } from "@/server/users/users";
import { hasReauth, reauthenticate } from "./reauth";
import { addSchoolAdmin, editLogin, logoutEverywhere, type PlatformChange, setAdminRole, tellSchoolAdmins } from "./school-users";

const idOf = (f: FormData, name: string) => {
  const n = Number(f.get(name));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** The school and the login from the form; the school must exist. */
async function target(f: FormData) {
  const schoolId = idOf(f, "schoolId");
  const userId = idOf(f, "userId");
  if (!schoolId || !(await db.school.findUnique({ where: { id: schoolId }, select: { id: true } }))) return null;
  return { schoolId, userId, sdb: forSchool(schoolId) };
}

const refresh = (schoolId: number) => revalidatePath(`/super/schools/${schoolId}/users`);

async function done(t: { schoolId: number; sdb: ReturnType<typeof forSchool> }, userId: number, what: PlatformChange) {
  await tellSchoolAdmins(t.sdb, t.schoolId, userId, what);
  refresh(t.schoolId);
}

export type ReauthState = { error?: "password"; ok?: boolean; at?: number };

/** The super admin's own password again: sensitive actions open for 10 minutes. */
export async function superReauthAction(_prev: ReauthState, formData: FormData): Promise<ReauthState> {
  const user = await assertPermission("super.manage");
  const ok = await reauthenticate(user.id, String(formData.get("password") ?? ""));
  if (!ok) return { error: "password", at: Date.now() };
  revalidatePath("/super", "layout");
  return { ok: true, at: Date.now() };
}

export async function superSetUserActiveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("super.manage");
  const t = await target(formData);
  if (!t?.userId) return { error: "notFound", at: Date.now() };
  const active = formData.get("active") === "1";
  const r = await setUserActive(t.sdb, t.schoolId, t.userId, active, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  await done(t, t.userId, active ? "on" : "off");
  return { at: Date.now() };
}

export async function superResetPasswordAction(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const user = await assertPermission("super.manage");
  if (!(await hasReauth(user.id))) return { error: "reauth", at: Date.now() };
  const t = await target(formData);
  if (!t?.userId) return { error: "notFound", at: Date.now() };
  const r = await adminResetPassword(t.sdb, t.schoolId, t.userId, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  await done(t, t.userId, "reset");
  return { tempPassword: r.tempPassword, at: Date.now() }; // shown once, in this row only
}

export async function superLogoutUserAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("super.manage");
  const t = await target(formData);
  if (!t?.userId) return { error: "notFound", at: Date.now() };
  const r = await logoutEverywhere(t.sdb, t.schoolId, t.userId, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  await done(t, t.userId, "logout");
  return { at: Date.now() };
}

export async function superSetAdminAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("super.manage");
  if (!(await hasReauth(user.id))) return { error: "reauth", at: Date.now() };
  const t = await target(formData);
  if (!t?.userId) return { error: "notFound", at: Date.now() };
  const admin = formData.get("admin") === "1";
  const r = await setAdminRole(t.sdb, t.schoolId, t.userId, admin, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  await done(t, t.userId, admin ? "admin" : "unadmin");
  return { at: Date.now() };
}

export type LoginEditState = { error?: string; done?: boolean; values?: { email: string; phone: string }; at?: number };

export async function superEditLoginAction(_prev: LoginEditState, formData: FormData): Promise<LoginEditState> {
  const user = await assertPermission("super.manage");
  const values = { email: String(formData.get("email") ?? ""), phone: String(formData.get("phone") ?? "") };
  if (!(await hasReauth(user.id))) return { error: "reauth", values, at: Date.now() };
  const t = await target(formData);
  if (!t?.userId) return { error: "notFound", values, at: Date.now() };
  const r = await editLogin(t.sdb, t.schoolId, t.userId, values, user.id);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  await done(t, t.userId, "login");
  return { done: true, at: Date.now() };
}

export type AddAdminState = { error?: string; tempPassword?: string; values?: { name: string; email: string; phone: string }; at?: number };

export async function superAddAdminAction(_prev: AddAdminState, formData: FormData): Promise<AddAdminState> {
  const user = await assertPermission("super.manage");
  const values = { name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? ""), phone: String(formData.get("phone") ?? "") };
  if (!(await hasReauth(user.id))) return { error: "reauth", values, at: Date.now() };
  const t = await target(formData);
  if (!t) return { error: "notFound", values, at: Date.now() };
  const r = await addSchoolAdmin(t.sdb, t.schoolId, values, user.id);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  await done(t, r.userId, "added");
  return { tempPassword: r.tempPassword, at: Date.now() }; // shown once
}
