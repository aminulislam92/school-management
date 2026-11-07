"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toEnglishDigits } from "@/lib/bangla";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { NamedFormState, RowActionState } from "./class-actions";
import { CLASS_SUBJECT_FIELDS, parseClassSubjectForm } from "./class-subject-schema";
import { parseClassSubjectCsv } from "./class-subject-import-schema";
import { addClassSubject, copyClassSubjects, importClassSubjects, planClassSubjectImport, removeClassSubject, saveElectiveRule, updateClassSubject, type PlannedCsLine } from "./class-subjects";

const PATH = "/admin/academic/class-subjects";

async function context() {
  const user = await assertPermission("academic.manage");
  const { school, sdb } = await getSchoolDb();
  return { user, schoolId: school.id, sdb };
}

const valuesOf = (formData: FormData) => Object.fromEntries(CLASS_SUBJECT_FIELDS.map((k) => [k, String(formData.get(k) ?? "")]));
const errorsOf = (issues: { path: PropertyKey[]; message: string }[]) => {
  const errors: Record<string, string> = {};
  for (const i of issues) {
    const field = String(i.path[0]);
    errors[/Full|Pass/.test(field) ? "marks" : field] ??= i.message;
  }
  return errors;
};

export async function addClassSubjectAction(_prev: NamedFormState, formData: FormData): Promise<NamedFormState> {
  const { user, schoolId, sdb } = await context();
  const values = valuesOf(formData);
  const parsed = parseClassSubjectForm(formData);
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues), values, at: Date.now() };

  const result = await addClassSubject(sdb, schoolId, parsed.data, user.id);
  if (!result.ok) return { errors: { [result.field ?? "form"]: result.error }, values, at: Date.now() };
  revalidatePath(PATH);
  // Keep group, type and marks for the next subject; clear the subject and order.
  return { saved: true, values: { ...values, subjectId: "", sortOrder: "" }, at: Date.now() };
}

export async function updateClassSubjectAction(_prev: NamedFormState, formData: FormData): Promise<NamedFormState> {
  const { user, schoolId, sdb } = await context();
  const values = valuesOf(formData);
  const parsed = parseClassSubjectForm(formData);
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues), values, at: Date.now() };

  const result = await updateClassSubject(sdb, schoolId, Number(formData.get("id")), parsed.data, user.id);
  if (!result.ok) return { errors: { [result.field ?? "form"]: result.error }, values, at: Date.now() };
  revalidatePath(PATH);
  redirect(`${PATH}?class=${parsed.data.classId}`);
}

export async function removeClassSubjectAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, schoolId, sdb } = await context();
  const result = await removeClassSubject(sdb, schoolId, Number(formData.get("id")), user.id);
  if (!result.ok) return { error: result.error, at: Date.now() };
  revalidatePath(PATH);
  return { at: Date.now() };
}

export type CopyState = { error?: string; copied?: number; at?: number };

export async function copyClassSubjectsAction(_prev: CopyState, formData: FormData): Promise<CopyState> {
  const { user, schoolId, sdb } = await context();
  const result = await copyClassSubjects(sdb, schoolId, Number(formData.get("fromClassId")), Number(formData.get("toClassId")), user.id);
  if (!result.ok) return { error: result.error, at: Date.now() };
  revalidatePath(PATH);
  return { copied: result.count, at: Date.now() };
}

export type CsImportState = { error?: string; missing?: string[]; lines?: PlannedCsLine[]; added?: number; saved?: boolean; at?: number };

/** The CSV's text: `intent=preview` shows what would happen, `intent=save` adds the new lines. */
export async function importClassSubjectsAction(_prev: CsImportState, formData: FormData): Promise<CsImportState> {
  const { user, schoolId, sdb } = await context();
  const text = String(formData.get("csv") ?? "");
  if (text.length > 300_000) return { error: "tooBig", at: Date.now() };
  const parsed = parseClassSubjectCsv(text);
  if (!parsed.ok) return { error: parsed.error, missing: parsed.missing, at: Date.now() };
  if (formData.get("intent") !== "save") return { lines: await planClassSubjectImport(sdb, parsed.lines), at: Date.now() };
  const r = await importClassSubjects(sdb, schoolId, parsed.lines, user.id);
  revalidatePath(PATH);
  return { lines: r.plan, added: r.added, saved: true, at: Date.now() };
}

export type RuleState = { error?: string; saved?: boolean; at?: number };

/** A class's (or group's) elective rule; an empty count clears it. */
export async function saveElectiveRuleAction(_prev: RuleState, formData: FormData): Promise<RuleState> {
  const { user, schoolId, sdb } = await context();
  const pickText = String(formData.get("pick") ?? "").trim();
  const groupText = String(formData.get("groupId") ?? "");
  const result = await saveElectiveRule(
    sdb, schoolId,
    { classId: Number(formData.get("classId")), groupId: groupText ? Number(groupText) : null, pick: pickText ? Number(toEnglishDigits(pickText)) : null, fourthRequired: formData.get("fourthRequired") === "on" },
    user.id,
  );
  if (!result.ok) return { error: result.error, at: Date.now() };
  revalidatePath(PATH);
  return { saved: true, at: Date.now() };
}
