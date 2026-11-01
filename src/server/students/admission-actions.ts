"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { admissionErrors, admitStudent, bdPhone, findGuardianByPhone, parseAdmissionForm, type AdmissionWarning } from "./admission";

export type AdmissionFormState = {
  errors?: Record<string, string>;
  warnings?: AdmissionWarning[];
  values?: Record<string, string | string[]>;
  created?: { studentId: number; studentCode: string; name: string };
  at?: number; // new on every result, so the form re-creates its fields
};

/** Everything the user typed, to refill the form after an error or warning. */
function submitted(f: FormData): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(f.keys())) {
    if (key.startsWith("$")) continue;
    const all = f.getAll(key).map(String);
    out[key] = key === "enrollment.electiveSubjectIds" ? all : (all[0] ?? "");
  }
  return out;
}

export async function admitStudentAction(_prev: AdmissionFormState, formData: FormData): Promise<AdmissionFormState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const values = submitted(formData);

  const parsed = parseAdmissionForm(formData);
  if (!parsed.success) return { errors: admissionErrors(parsed.error), values, at: Date.now() };

  const result = await admitStudent(sdb, school.id, parsed.data, user.id, { acceptWarnings: formData.get("acceptWarnings") === "on" });
  if (!result.ok) return { errors: result.errors, warnings: result.warnings, values, at: Date.now() };

  revalidatePath("/admin/students");
  return { created: { studentId: result.studentId, studentCode: result.studentCode, name: parsed.data.student.nameBn }, at: Date.now() };
}

export type GuardianLookup =
  | { found: false; badPhone?: boolean }
  | { found: true; name: string; nid: string | null; occupation: string | null; children: { nameBn: string; studentCode: string }[] };

/** "Search" next to a guardian's phone: is this guardian already in the school (a brother's or sister's guardian)? */
export async function lookupGuardianAction(rawPhone: string): Promise<GuardianLookup> {
  await assertPermission("student.write");
  const phone = bdPhone.safeParse(rawPhone);
  if (!phone.success) return { found: false, badPhone: true };
  const { sdb } = await getSchoolDb();
  const g = await findGuardianByPhone(sdb, phone.data);
  if (!g) return { found: false };
  return { found: true, name: g.name, nid: g.nid, occupation: g.occupation, children: g.children.map((c) => ({ nameBn: c.nameBn, studentCode: c.studentCode })) };
}
