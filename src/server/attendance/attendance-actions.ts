"use server";

import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { absenceSms, tryAutoSms, type AutoSms } from "@/server/sms/auto";
import { saveAttendance } from "./attendance";

export type AttendanceState = {
  error?: string;
  /** How many students' status changed (0 = nothing new). */
  changed?: number;
  absent?: number;
  /** The absence SMS (only when today's sheet was saved). */
  sms?: AutoSms;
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
  const today = toDhakaYmd(new Date());
  const r = await saveAttendance(sdb, school.id, user, { ...ids, marks }, today);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  // "absent today" makes sense only today; an earlier day corrected later sends nothing
  const sms = ids.date === today ? await tryAutoSms(() => absenceSms(sdb, school, { date: today, nowAbsent: r.nowAbsent, noLongerAbsent: r.noLongerAbsent })) : undefined;
  revalidatePath("/admin/attendance");
  return { changed: r.changed, absent: r.absent, sms, values, at: Date.now() };
}
