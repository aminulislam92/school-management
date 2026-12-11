"use server";

// The admin's ZKTeco machines (T23.2): add one, or change its name, whose it is, on/off.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parseDeviceForm, saveDevice, type DeviceValues } from "./devices";

export type DeviceState = { errors?: Record<string, string>; values?: DeviceValues; saved?: boolean; at?: number };

export async function saveDeviceAction(id: number | null, _prev: DeviceState, formData: FormData): Promise<DeviceState> {
  const user = await assertPermission("timeAttendance.setup");
  const values: DeviceValues = {
    serial: String(formData.get("serial") ?? ""),
    name: String(formData.get("name") ?? ""),
    audience: String(formData.get("audience") ?? ""),
    isActive: formData.get("isActive") === "on" ? "on" : "",
  };
  const p = parseDeviceForm(values);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await saveDevice(sdb, school.id, id, p.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  revalidatePath("/admin/time-attendance/devices");
  return { saved: true, values: id ? values : undefined, at: Date.now() };
}
