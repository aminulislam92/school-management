"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { NamedFormState, RowActionState } from "./class-actions";
import { parseEditSubjectForm, parseNewSubjectForm, SUBJECT_FIELDS } from "./subject-schema";
import { parseSubjectCsv } from "./subject-import-schema";
import { createSubject, deleteSubject, importSubjects, planSubjectImport, saveOldSplit, setSubjectActive, updateSubject, type PlannedLine } from "./subjects";
import { parseSplitForm } from "@/server/exams/irregular-schema";

const PATH = "/admin/academic/subjects";

async function context() {
  const user = await assertPermission("academic.manage");
  const { school, sdb } = await getSchoolDb();
  return { user, schoolId: school.id, sdb };
}

const errorsOf = (issues: { path: PropertyKey[]; message: string }[]) => {
  const errors: Record<string, string> = {};
  for (const i of issues) errors[String(i.path[0] ?? "form")] ??= i.message;
  return errors;
};

export async function createSubjectAction(_prev: NamedFormState, formData: FormData): Promise<NamedFormState> {
  const { user, schoolId, sdb } = await context();
  const values = Object.fromEntries(SUBJECT_FIELDS.map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = parseNewSubjectForm(formData);
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues), values, at: Date.now() };

  const result = await createSubject(sdb, schoolId, parsed.data, user.id);
  if (!result.ok) return { errors: { [result.field ?? "form"]: result.error }, values, at: Date.now() };
  revalidatePath(PATH);
  // Keep the kind for the next entry; clear the rest.
  return { saved: true, values: { kind: values.kind }, at: Date.now() };
}

export async function updateSubjectAction(_prev: NamedFormState, formData: FormData): Promise<NamedFormState> {
  const { user, schoolId, sdb } = await context();
  const values = Object.fromEntries(["nameBn", "nameEn", "code", "religion"].map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = parseEditSubjectForm(formData);
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues), values, at: Date.now() };

  const result = await updateSubject(sdb, schoolId, Number(formData.get("id")), parsed.data, user.id);
  if (!result.ok) return { errors: { [result.field ?? "form"]: result.error }, values, at: Date.now() };
  revalidatePath(PATH);
  redirect(PATH);
}

export async function setSubjectActiveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, schoolId, sdb } = await context();
  const result = await setSubjectActive(sdb, schoolId, Number(formData.get("id")), formData.get("active") === "1", user.id);
  if (!result.ok) return { error: result.error, at: Date.now() };
  revalidatePath(PATH);
  return { at: Date.now() };
}

export async function deleteSubjectAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, schoolId, sdb } = await context();
  const result = await deleteSubject(sdb, schoolId, Number(formData.get("id")), user.id);
  if (!result.ok) return { error: result.error, at: Date.now() };
  revalidatePath(PATH);
  return { at: Date.now() };
}

export type ImportState = {
  error?: string; missing?: string[];
  lines?: PlannedLine[]; added?: number; saved?: boolean; at?: number;
};

/** The CSV's text (read in the browser): `intent=preview` shows what would happen, `intent=save` saves the new lines. */
export async function importSubjectsAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const { user, schoolId, sdb } = await context();
  const text = String(formData.get("csv") ?? "");
  if (text.length > 200_000) return { error: "tooBig", at: Date.now() };
  const parsed = parseSubjectCsv(text);
  if (!parsed.ok) return { error: parsed.error, missing: parsed.missing, at: Date.now() };
  if (formData.get("intent") !== "save") return { lines: await planSubjectImport(sdb, parsed.lines), at: Date.now() };
  const r = await importSubjects(sdb, schoolId, parsed.lines, user.id);
  revalidatePath(PATH);
  return { lines: r.plan, added: r.added, saved: true, at: Date.now() };
}

export type OldSplitState = { error?: string; values?: Record<string, string>; saved?: boolean; at?: number };

/** T8.8: the split for irregular candidates' exams once the subject is out of the setup (bound: id). */
export async function saveOldSplitAction(id: number, _prev: OldSplitState, formData: FormData): Promise<OldSplitState> {
  const { user, schoolId, sdb } = await context();
  const values = Object.fromEntries(["writtenFull", "writtenPass", "mcqFull", "mcqPass", "practicalFull", "practicalPass"].map((k) => [k, String(formData.get(k) ?? "")]));
  const p = parseSplitForm(values);
  if (!p.ok) return { error: p.error, values, at: Date.now() };
  const r = await saveOldSplit(sdb, schoolId, id, p.split, user.id);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(`${PATH}/${id}/edit`);
  return { saved: true, at: Date.now() };
}
