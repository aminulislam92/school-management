"use server";

import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { saveAttendance } from "./attendance";

export type AttendanceState = {
  error?: string;
  /** How many students' status changed (0 = nothing new). */
  changed?: number;
  absent?: number;
  values?: Record<string, string>;
  at?: number;
};

/** The sheet: one radio group `e:<enrollmentId>` per student. Bound with section and date on the page. */
export async function saveAttendanceAction(ids: { sectionId: number; date: string }, _prev: AttendanceState, formData: FormData): Promise<AttendanceState> {
  // The permission says "may take attendance at all"; which sections is checked inside saveAttendance.
  const user = await assertPermission("attendance.take");
  const { school, sdb } = await getSchoolDb();
  const marks: Record<number, string> = {};
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("e:")) continue;
    values[k] = String(v);
    marks[Number(k.slice(2))] = String(v);
  }
  const r = await saveAttendance(sdb, school.id, user, { ...ids, marks }, toDhakaYmd(new Date()));
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath("/admin/attendance");
  return { changed: r.changed, absent: r.absent, values, at: Date.now() };
}
