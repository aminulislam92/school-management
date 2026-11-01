"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { RowActionState } from "@/server/academic/class-actions";
import { removePhoto } from "@/server/students/photo";
import { fieldErrors, rolesFromForm, StaffInput, staffFormValues } from "./staff-schema";
import { createStaff, createStaffLogin, setStaffActive, setStaffRoles, updateStaff } from "./staff";

export type StaffFormState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: "saved" | "unchanged"; at?: number };
export type LoginFormState = { errors?: Record<string, string>; created?: { tempPassword: string; phone: string; email: string | null }; saved?: boolean; at?: number };

function refresh(staffId?: number) {
  revalidatePath("/admin/staff");
  if (staffId) revalidatePath(`/admin/staff/${staffId}`);
}

export async function createStaffAction(_prev: StaffFormState, formData: FormData): Promise<StaffFormState> {
  const user = await assertPermission("staff.manage");
  const { school, sdb } = await getSchoolDb();
  const values = staffFormValues(formData);
  const parsed = StaffInput.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values, at: Date.now() };
  const r = await createStaff(sdb, school.id, parsed.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refresh();
  redirect(`/admin/staff/${r.staffId}?created=1`); // next: their login account
}

/** Bound on the page: updateStaffAction.bind(null, id). */
export async function updateStaffAction(staffId: number, _prev: StaffFormState, formData: FormData): Promise<StaffFormState> {
  const user = await assertPermission("staff.manage");
  const { school, sdb } = await getSchoolDb();
  const values = staffFormValues(formData);
  const parsed = StaffInput.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values, at: Date.now() };
  const r = await updateStaff(sdb, school.id, staffId, parsed.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refresh(staffId);
  return { saved: r.changed ? "saved" : "unchanged", values, at: Date.now() };
}

export async function createStaffLoginAction(staffId: number, _prev: LoginFormState, formData: FormData): Promise<LoginFormState> {
  const user = await assertPermission("staff.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await createStaffLogin(sdb, school.id, staffId, rolesFromForm(formData), user.id);
  if (!r.ok) return { errors: r.errors, at: Date.now() };
  refresh(staffId);
  // Shown once, right here; it is not stored anywhere readable.
  return { created: { tempPassword: r.tempPassword, phone: r.phone, email: r.email }, at: Date.now() };
}

export async function setStaffRolesAction(staffId: number, _prev: LoginFormState, formData: FormData): Promise<LoginFormState> {
  const user = await assertPermission("staff.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await setStaffRoles(sdb, school.id, staffId, rolesFromForm(formData), user.id);
  if (!r.ok) return { errors: r.errors, at: Date.now() };
  refresh(staffId);
  return { saved: true, at: Date.now() };
}

export async function setStaffActiveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("staff.manage");
  const { school, sdb } = await getSchoolDb();
  const staffId = Number(formData.get("staffId"));
  if (!Number.isInteger(staffId) || staffId <= 0) return { error: "notFound", at: Date.now() };
  const r = await setStaffActive(sdb, school.id, staffId, formData.get("active") === "1", user.id);
  if (!r.ok) return { error: Object.values(r.errors)[0], at: Date.now() };
  refresh(staffId);
  return { at: Date.now() };
}

export async function removeStaffPhotoAction(staffId: number): Promise<{ ok: boolean }> {
  const user = await assertPermission("staff.manage");
  if (!Number.isInteger(staffId) || staffId <= 0) return { ok: false };
  const { school, sdb } = await getSchoolDb();
  const ok = await removePhoto(sdb, school.id, "staff", staffId, user.id);
  refresh(staffId);
  return { ok };
}
