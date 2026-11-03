"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { RowActionState } from "@/server/academic/class-actions";
import { issueTc, undoTc } from "./leaving";
import { TcInput, tcErrors, tcFormValues } from "./leaving-schema";

export type TcFormState = { errors?: Record<string, string>; values?: Record<string, string>; at?: number };

/** Bound to the student's id on the page: issueTcAction.bind(null, id). */
export async function issueTcAction(studentId: number, _prev: TcFormState, formData: FormData): Promise<TcFormState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const values = tcFormValues(formData);
  const parsed = TcInput.safeParse(values);
  if (!parsed.success) return { errors: tcErrors(parsed.error), values, at: Date.now() };
  const r = await issueTc(sdb, school.id, studentId, { ...parsed.data, duesOk: formData.get("duesOk") === "1" }, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  revalidatePath("/admin/students");
  revalidatePath("/admin/guardians");
  redirect(`/admin/students/${studentId}?saved=tc`);
}

export async function undoTcAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const studentId = Number(formData.get("studentId"));
  if (!Number.isInteger(studentId) || studentId <= 0) return { error: "notFound", at: Date.now() };
  const r = await undoTc(sdb, school.id, studentId, user.id);
  if (!r.ok) return { error: Object.values(r.errors)[0], at: Date.now() };
  revalidatePath("/admin/students");
  revalidatePath("/admin/guardians");
  revalidatePath(`/admin/students/${studentId}`);
  return { at: Date.now() };
}
