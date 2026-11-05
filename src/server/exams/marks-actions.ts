"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { MarkPart, RawMark } from "@/server/services/marks";
import { saveMarks, setMarksLocked } from "./marks";

export type MarksFormState = {
  error?: string;
  rows?: Record<number, { error: string; part: MarkPart }>;
  values?: Record<string, string>;
  changed?: number;
  at?: number;
};

/** One sheet (bound on the page). Fields: ids, `<enrollmentId>:written|mcq|practical`, `<enrollmentId>:absent`. */
export async function saveMarksAction(examId: number, sectionId: number, examSubjectId: number, _prev: MarksFormState, formData: FormData): Promise<MarksFormState> {
  const user = await assertPermission("marks.enter");
  const { school, sdb } = await getSchoolDb();
  const ids = String(formData.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (/^\d+:(written|mcq|practical|absent)$/.test(k)) values[k] = String(v);
  const rows: Record<number, RawMark> = {};
  for (const id of ids) {
    rows[id] = { written: values[`${id}:written`], mcq: values[`${id}:mcq`], practical: values[`${id}:practical`], absent: values[`${id}:absent`] === "1" };
  }
  const r = await saveMarks(sdb, school.id, user, { examId, sectionId, examSubjectId, rows });
  if (!r.ok) return { error: r.error, rows: r.error === "rows" ? r.rows : undefined, values, at: Date.now() };
  revalidatePath(`/admin/exams/${examId}/marks`);
  return { changed: r.changed, at: Date.now() };
}

export async function setMarksLockedAction(examId: number, locked: boolean): Promise<{ error?: string; at?: number }> {
  const user = await assertPermission("exam.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await setMarksLocked(sdb, school.id, examId, locked, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(`/admin/exams/${examId}`);
  revalidatePath(`/admin/exams/${examId}/marks`);
  revalidatePath("/admin/exams");
  revalidatePath("/admin/marks");
  return { at: Date.now() };
}
