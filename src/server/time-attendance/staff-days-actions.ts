"use server";

// The staff's days from the machines (T23.5, /admin/time-attendance/staff): correct a day with a
// reason, take a correction back, count a day again now. The admin only (timeAttendance.setup;
// module timeAttendance — assertPermission checks both, and view-only schools).
import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { backToMachine, computeStaffDays, correctStaffDay, type CorrectionInput } from "./staff-days";

export type CorrectState = { ok?: boolean; errors?: Record<string, string>; values?: Omit<CorrectionInput, "staffId" | "date">; at?: number };

export async function correctStaffDayAction(staffId: number, date: string, _prev: CorrectState, formData: FormData): Promise<CorrectState> {
  const user = await assertPermission("timeAttendance.setup");
  const text = (k: string) => String(formData.get(k) ?? "").trim();
  const values = { status: text("status"), inTime: text("inTime"), outTime: text("outTime"), reason: text("reason") };
  const { school, sdb } = await getSchoolDb();
  const r = await correctStaffDay(sdb, school.id, { staffId, date, ...values }, user.id, toDhakaYmd(new Date()));
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  revalidatePath("/admin/time-attendance/staff");
  return { ok: true, at: Date.now() };
}

export async function backToMachineAction(staffId: number, date: string) {
  const user = await assertPermission("timeAttendance.setup");
  const { school, sdb } = await getSchoolDb();
  await backToMachine(sdb, school.id, staffId, date, user.id, toDhakaYmd(new Date()));
  revalidatePath("/admin/time-attendance/staff");
}

export async function recomputeDayAction(date: string) {
  await assertPermission("timeAttendance.setup");
  const { school, sdb } = await getSchoolDb();
  await computeStaffDays(sdb, school.id, date, toDhakaYmd(new Date()));
  revalidatePath("/admin/time-attendance/staff");
}
