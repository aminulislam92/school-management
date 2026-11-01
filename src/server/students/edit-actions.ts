"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { admissionErrors, submittedValues, type AdmissionWarning } from "./admission-schema";
import { parseEditForm, updateStudent } from "./edit";

export type EditFormState = {
  errors?: Record<string, string>;
  warnings?: AdmissionWarning[];
  values?: Record<string, string | string[]>;
  at?: number; // new on every result, so the form re-creates its fields
};

/** Bound to the student's id on the page: updateStudentAction.bind(null, id). */
export async function updateStudentAction(studentId: number, _prev: EditFormState, formData: FormData): Promise<EditFormState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const values = submittedValues(formData);

  const parsed = parseEditForm(formData);
  if (!parsed.success) return { errors: admissionErrors(parsed.error), values, at: Date.now() };

  const result = await updateStudent(sdb, school.id, studentId, parsed.data, user.id, { acceptWarnings: formData.get("acceptWarnings") === "on" });
  if (!result.ok) return { errors: result.errors, warnings: result.warnings, values, at: Date.now() };

  revalidatePath("/admin/students");
  // Back to the profile, which says "saved" (or "nothing changed").
  redirect(`/admin/students/${studentId}?saved=${result.changed ? "1" : "0"}`);
}
