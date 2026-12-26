"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { RowActionState } from "@/server/academic/class-actions";
import { removePhoto } from "@/server/students/photo";
import { fieldErrors, rolesFromForm, StaffInput, staffFormValues } from "./staff-schema";
import { parseStaffCsv } from "./staff-import-schema";
import { deleteStaff, type StaffRecord } from "./staff-delete";
import { createStaff, createStaffLogin, importStaff, planStaffImport, setStaffActive, setStaffRoles, updateStaff, type ImportedLogin, type PlannedStaffLine } from "./staff";

/** added (T2.17): saved with "save and add another" — the form empties and names who was saved. */
export type StaffFormState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: "saved" | "unchanged"; added?: { id: number; name: string }; at?: number };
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
  // T2.17: the button pressed says where to go — back to the list (the new one marked there, with a
  // link to make their login), or stay on an empty form for the next one
  if (formData.get("then") === "another") return { added: { id: r.staffId, name: parsed.data.nameBn || parsed.data.nameEn }, at: Date.now() };
  redirect(`/admin/staff?added=${r.staffId}`);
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

export type DeleteStaffState = { error?: "notFound" | "self" | "hasRecords"; records?: Partial<Record<StaffRecord, number>>; at?: number };

/** T2.20: a staff member added by mistake, deleted (bound: deleteStaffAction.bind(null, id)). */
export async function deleteStaffAction(staffId: number): Promise<DeleteStaffState> {
  const user = await assertPermission("staff.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await deleteStaff(sdb, school.id, staffId, user.id);
  if (!r.ok) return { error: r.error, records: r.records, at: Date.now() };
  refresh();
  revalidatePath("/", "layout"); // the website's teachers, if they were shown there
  redirect("/admin/staff?deleted=1");
}

export async function removeStaffPhotoAction(staffId: number): Promise<{ ok: boolean }> {
  const user = await assertPermission("staff.manage");
  if (!Number.isInteger(staffId) || staffId <= 0) return { ok: false };
  const { school, sdb } = await getSchoolDb();
  const ok = await removePhoto(sdb, school.id, "staff", staffId, user.id);
  refresh(staffId);
  return { ok };
}

export type StaffImportState = {
  error?: string;
  missing?: string[];
  lines?: PlannedStaffLine[];
  saved?: boolean;
  added?: number;
  logins?: ImportedLogin[];
  at?: number;
};

/** A staff CSV: `intent=preview` shows what each line will do, `intent=save` adds the new ones. */
export async function importStaffAction(_prev: StaffImportState, formData: FormData): Promise<StaffImportState> {
  const user = await assertPermission("staff.manage");
  const { school, sdb } = await getSchoolDb();
  const text = String(formData.get("csv") ?? "");
  if (text.length > 300_000) return { error: "tooBig", at: Date.now() };
  const parsed = parseStaffCsv(text);
  if (!parsed.ok) return { error: parsed.error, missing: parsed.missing, at: Date.now() };
  if (formData.get("intent") !== "save") return { lines: await planStaffImport(sdb, parsed.lines), at: Date.now() };
  const r = await importStaff(sdb, school.id, parsed.lines, user.id);
  revalidatePath("/admin/staff");
  return { lines: r.plan, added: r.added, logins: r.logins, saved: true, at: Date.now() };
}
