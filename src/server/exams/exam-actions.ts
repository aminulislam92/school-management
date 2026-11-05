"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { examFormValues, parseExamForm, parseSubjectGrid, type ExamValues } from "./exam-schema";
import { createExam, deleteExam, resetExamSubjects, saveExamSubjects, updateExam } from "./exams";

export type ExamFormState = { errors?: Record<string, string>; values?: ExamValues; saved?: boolean; at?: number };
export type GridState = { errors?: Record<number, string>; values?: Record<string, string>; changed?: number; at?: number };
export type ResetState = { updated?: number; added?: number; error?: string; at?: number };
export type DeleteState = { error?: string; at?: number };

async function context() {
  const user = await assertPermission("exam.manage");
  const { school, sdb } = await getSchoolDb();
  return { user, schoolId: school.id, sdb };
}

/** New exam (id = null) → its page; an edit stays on the page. */
export async function saveExamAction(id: number | null, _prev: ExamFormState, formData: FormData): Promise<ExamFormState> {
  const { user, schoolId, sdb } = await context();
  const values = examFormValues(formData);
  const parsed = parseExamForm(values);
  if (!parsed.ok) return { errors: parsed.errors, values, at: Date.now() };
  const r = id ? await updateExam(sdb, schoolId, id, parsed.data, user.id) : await createExam(sdb, schoolId, parsed.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  revalidatePath("/admin/exams");
  if (!id) redirect(`/admin/exams/${r.id}`);
  revalidatePath(`/admin/exams/${id}`);
  return { saved: true, values, at: Date.now() };
}

export async function deleteExamAction(id: number): Promise<DeleteState> {
  const { user, schoolId, sdb } = await context();
  const r = await deleteExam(sdb, schoolId, id, user.id);
  if (!r.ok) return { error: Object.values(r.errors)[0], at: Date.now() };
  revalidatePath("/admin/exams");
  redirect("/admin/exams");
}

/** One class's marks split. Fields: ids (comma list), `<id>:<field>`. */
export async function saveExamSubjectsAction(examId: number, classId: number, _prev: GridState, formData: FormData): Promise<GridState> {
  const { user, schoolId, sdb } = await context();
  const ids = String(formData.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (/^\d+:\w+$/.test(k)) values[k] = String(v);
  const g = parseSubjectGrid(values, ids);
  if (!g.ok) return { errors: g.errors, values, at: Date.now() };
  const r = await saveExamSubjects(sdb, schoolId, examId, classId, g.rows, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  revalidatePath(`/admin/exams/${examId}`);
  return { changed: r.changed, at: Date.now() };
}

export async function resetExamSubjectsAction(examId: number, classId: number): Promise<ResetState> {
  const { user, schoolId, sdb } = await context();
  const r = await resetExamSubjects(sdb, schoolId, examId, classId, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(`/admin/exams/${examId}`);
  return { updated: r.updated, added: r.added, at: Date.now() };
}
