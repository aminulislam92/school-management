"use server";

import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission, requireFeature } from "@/server/auth/dal";
import { saveStaffAttendance } from "./attendance";

export type StaffAttendanceState = {
  error?: string;
  /** How many people's status changed (0 = nothing to save). */
  changed?: number;
  values?: Record<string, string>;
  at?: number;
};

/** The day form: one radio group `s:<staffId>` per person. Bound with the date on the page. */
export async function saveStaffAttendanceAction(date: string, _prev: StaffAttendanceState, formData: FormData): Promise<StaffAttendanceState> {
  const user = await assertPermission("staff.manage");
  await requireFeature("attendance");
  const { school, sdb } = await getSchoolDb();
  const marks: Record<number, string> = {};
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("s:")) continue;
    values[k] = String(v);
    marks[Number(k.slice(2))] = String(v);
  }
  const r = await saveStaffAttendance(sdb, school.id, { date, marks }, user.id, toDhakaYmd(new Date()));
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath("/admin/staff/attendance");
  return { changed: r.changed, values, at: Date.now() };
}
