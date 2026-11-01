"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { RowActionState } from "@/server/academic/class-actions";
import { GuardianEditInput, guardianErrors, guardianFormValues, LinkGuardianInput } from "./guardian-schema";
import { linkGuardian, setPrimaryGuardian, unlinkGuardian, updateGuardian } from "./guardians";

export type GuardianFormState = {
  errors?: Record<string, string>;
  values?: Record<string, string>;
  saved?: "saved" | "unchanged" | "linked";
  at?: number; // new on every result, so the form re-creates its fields
};

const num = (f: FormData, k: string) => {
  const n = Number(f.get(k));
  return Number.isInteger(n) && n > 0 ? n : null;
};

function refresh(studentId?: number) {
  revalidatePath("/admin/guardians");
  revalidatePath("/admin/students");
  if (studentId) revalidatePath(`/admin/students/${studentId}`);
}

/** Bound to the guardian's id on the page: updateGuardianAction.bind(null, id). */
export async function updateGuardianAction(guardianId: number, _prev: GuardianFormState, formData: FormData): Promise<GuardianFormState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const values = guardianFormValues(formData);
  const parsed = GuardianEditInput.safeParse(values);
  if (!parsed.success) return { errors: guardianErrors(parsed.error), values, at: Date.now() };
  const r = await updateGuardian(sdb, school.id, guardianId, parsed.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refresh();
  return { saved: r.changed ? "saved" : "unchanged", values, at: Date.now() };
}

export async function linkGuardianAction(_prev: GuardianFormState, formData: FormData): Promise<GuardianFormState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const values = guardianFormValues(formData);
  const studentId = num(formData, "studentId");
  if (!studentId) return { errors: { form: "notFound" }, values, at: Date.now() };
  const parsed = LinkGuardianInput.safeParse(values);
  if (!parsed.success) return { errors: guardianErrors(parsed.error), values, at: Date.now() };
  const r = await linkGuardian(sdb, school.id, studentId, parsed.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refresh(studentId);
  return { saved: "linked", at: Date.now() }; // empty form for the next one
}

export async function setPrimaryGuardianAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const studentId = num(formData, "studentId");
  const guardianId = num(formData, "guardianId");
  if (!studentId || !guardianId) return { error: "notLinked", at: Date.now() };
  const r = await setPrimaryGuardian(sdb, school.id, studentId, guardianId, user.id);
  if (!r.ok) return { error: Object.values(r.errors)[0], at: Date.now() };
  refresh(studentId);
  return { at: Date.now() };
}

export async function unlinkGuardianAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const studentId = num(formData, "studentId");
  const guardianId = num(formData, "guardianId");
  if (!studentId || !guardianId) return { error: "notLinked", at: Date.now() };
  const r = await unlinkGuardian(sdb, school.id, studentId, guardianId, user.id);
  if (!r.ok) return { error: Object.values(r.errors)[0], at: Date.now() };
  refresh(studentId);
  return { at: Date.now() };
}
