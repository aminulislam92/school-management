"use server";
// T2.21: /admin/students/[id]/class-fix — "check" says what would happen; "apply" does it.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { admissionErrors, admissionFromForm, EnrollmentInput, submittedValues } from "./admission-schema";
import { correctClass, planClassFix, type ClassFixBlock, type ClassFixPlan } from "./class-correction";

export type ClassFixState = {
  errors?: Record<string, string>;
  blocks?: Partial<Record<ClassFixBlock, number>>;
  plan?: ClassFixPlan;
  values?: Record<string, string | string[]>;
  at?: number;
};

/** Bound to the student: classFixAction.bind(null, id). */
export async function classFixAction(studentId: number, _prev: ClassFixState, formData: FormData): Promise<ClassFixState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const values = submittedValues(formData);
  const parsed = EnrollmentInput.safeParse(admissionFromForm(formData).enrollment);
  if (!parsed.success) return { errors: admissionErrors(parsed.error), values, at: Date.now() };

  if (formData.get("step") !== "apply") {
    const r = await planClassFix(sdb, studentId, parsed.data);
    if (!r.ok) return { errors: { [r.field]: r.code }, blocks: r.blocks, values, at: Date.now() };
    return { plan: { from: r.from, to: r.to, rebill: r.rebill, examFees: r.examFees, kept: r.kept }, values, at: Date.now() };
  }
  const r = await correctClass(sdb, school.id, studentId, parsed.data, user.id, toDhakaYmd(new Date()));
  if (!r.ok) return { errors: { [r.field]: r.code }, blocks: r.blocks, values, at: Date.now() };
  revalidatePath("/admin/students");
  revalidatePath(`/admin/students/${studentId}`);
  redirect(`/admin/students/${studentId}?saved=${r.made ? "classFix" : "classFixNoBills"}`);
}
