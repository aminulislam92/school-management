"use server";

// T10.10: the office changes an application's subjects before admission (admission.manage).
// Bound to the circular and the application; read through sdb (another school's finds nothing).
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { changeApplicationSubjects } from "./application-subjects";

export type SubjectChangeState = { errors?: Record<string, string>; values?: Record<string, string>; done?: boolean; at?: number };

export async function changeApplicationSubjectsAction(circularId: number, applicationId: number, _prev: SubjectChangeState, formData: FormData): Promise<SubjectChangeState> {
  const user = await assertPermission("admission.manage");
  const values = { electiveSubjectIds: String(formData.get("electiveSubjectIds") ?? ""), optionalSubjectId: String(formData.get("optionalSubjectId") ?? "") };
  const { school, sdb } = await getSchoolDb();
  const r = await changeApplicationSubjects(sdb, school.id, circularId, applicationId, values, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  revalidatePath(`/admin/admission/${circularId}`, "layout");
  return { done: true, values, at: Date.now() };
}
