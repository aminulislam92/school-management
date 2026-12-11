"use server";

// Time attendance's settings page (T23.1): the rules and the staff's shifts. The admin only
// (timeAttendance.setup; module timeAttendance — assertPermission checks both).
import { revalidatePath } from "next/cache";
import type { Shift } from "@prisma/client";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parseTaForm, TA_NUMBERS, TA_TIMES, type TaValues } from "./ta-rules";
import { saveStaffShifts, saveTaSettings } from "./ta-settings";

export type TaState = { errors?: Record<string, string>; values?: TaValues; saved?: boolean; at?: number };

export async function saveTaSettingsAction(_prev: TaState, formData: FormData): Promise<TaState> {
  const user = await assertPermission("timeAttendance.setup");
  const text = (k: string) => String(formData.get(k) ?? "").trim();
  const values = {
    ...Object.fromEntries([...TA_TIMES, ...Object.keys(TA_NUMBERS)].map((k) => [k, text(k)])),
    staffMethods: formData.getAll("staffMethods").map(String),
    studentMethods: formData.getAll("studentMethods").map(String),
    smsArrival: formData.get("smsArrival") === "on" ? "on" : "",
    smsDeparture: formData.get("smsDeparture") === "on" ? "on" : "",
    bioSync: formData.get("bioSync") === "on" ? "on" : "",
  } as TaValues;
  const p = parseTaForm(values);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await saveTaSettings(sdb, school.id, p.data, user.id);
  revalidatePath("/admin/time-attendance", "layout");
  return { saved: true, at: Date.now() };
}

export type ShiftState = { changed?: number; at?: number };

/** Fields "shift-<staffId>" = MORNING | DAY. */
export async function saveStaffShiftsAction(_prev: ShiftState, formData: FormData): Promise<ShiftState> {
  const user = await assertPermission("timeAttendance.setup");
  const wanted = new Map<number, Shift>();
  for (const [k, v] of formData.entries()) {
    const id = Number(k.startsWith("shift-") ? k.slice(6) : NaN);
    if (Number.isInteger(id) && id > 0 && (v === "MORNING" || v === "DAY")) wanted.set(id, v);
  }
  const { school, sdb } = await getSchoolDb();
  const changed = await saveStaffShifts(sdb, school.id, wanted, user.id);
  revalidatePath("/admin/time-attendance/settings");
  return { changed, at: Date.now() };
}
