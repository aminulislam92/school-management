"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { RowActionState } from "./class-actions";
import { parseTeacherCsv } from "./teacher-import-schema";
import { copyTeachers, importTeachers, planTeacherImport, saveSectionTeachers, type PlannedTeacherLine } from "./teachers";

const PATH = "/admin/academic/teachers";

export type SectionTeachersState = {
  error?: string;
  /** "saved" or "unchanged" after a good save. */
  done?: "saved" | "unchanged";
  values?: Record<string, string>;
  at?: number;
};

const idOrNull = (v: FormDataEntryValue | null) => {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : null;
};

/** One section's form: `classTeacher` and one `subject:<id>` select per subject. */
export async function saveSectionTeachersAction(
  ids: { sessionId: number; sectionId: number },
  _prev: SectionTeachersState,
  formData: FormData,
): Promise<SectionTeachersState> {
  const user = await assertPermission("academic.manage");
  const { school, sdb } = await getSchoolDb();
  const values: Record<string, string> = {};
  const subjectTeachers: Record<number, number | null> = {};
  for (const [k, v] of formData.entries()) {
    if (k === "classTeacher" || k.startsWith("subject:")) values[k] = String(v);
    if (k.startsWith("subject:")) {
      const subjectId = idOrNull(k.slice("subject:".length));
      if (subjectId === null) return { error: "subject", values, at: Date.now() };
      subjectTeachers[subjectId] = idOrNull(v);
    }
  }
  const result = await saveSectionTeachers(
    sdb,
    school.id,
    { ...ids, classTeacherId: idOrNull(formData.get("classTeacher")), subjectTeachers },
    user.id,
  );
  if (!result.ok) return { error: result.error, values, at: Date.now() };
  revalidatePath(PATH);
  revalidatePath("/admin/staff", "layout"); // staff profiles list what they teach
  return { done: result.changed ? "saved" : "unchanged", values, at: Date.now() };
}

export async function copyTeachersAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("academic.manage");
  const { school, sdb } = await getSchoolDb();
  const result = await copyTeachers(
    sdb,
    school.id,
    { classId: Number(formData.get("classId")), fromSessionId: Number(formData.get("fromSessionId")), toSessionId: Number(formData.get("toSessionId")) },
    user.id,
  );
  if (!result.ok) return { error: `teachers.${result.error}`, at: Date.now() };
  if (result.count === 0) return { error: "teachers.nothingToCopy", at: Date.now() };
  revalidatePath(PATH);
  revalidatePath("/admin/staff", "layout");
  return { at: Date.now() };
}

export type TeacherImportState = {
  error?: string;
  missing?: string[];
  lines?: PlannedTeacherLine[];
  saved?: boolean;
  count?: number;
  at?: number;
};

/** A teachers CSV: `intent=preview` shows what each line will do, `intent=save` does it. */
export async function importTeachersAction(_prev: TeacherImportState, formData: FormData): Promise<TeacherImportState> {
  const user = await assertPermission("academic.manage");
  const { school, sdb } = await getSchoolDb();
  const text = String(formData.get("csv") ?? "");
  if (text.length > 300_000) return { error: "tooBig", at: Date.now() };
  const parsed = parseTeacherCsv(text);
  if (!parsed.ok) return { error: parsed.error, missing: parsed.missing, at: Date.now() };
  if (formData.get("intent") !== "save") return { lines: await planTeacherImport(sdb, parsed.lines), at: Date.now() };
  const r = await importTeachers(sdb, school.id, parsed.lines, user.id);
  revalidatePath(PATH);
  revalidatePath("/admin/staff", "layout");
  return { lines: r.plan, count: r.saved, saved: true, at: Date.now() };
}
