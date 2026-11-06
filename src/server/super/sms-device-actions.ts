"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import type { SmsFormState } from "./sms-actions";
import { parseDeviceForm, parseSimForm } from "./sms-device-schema";
import { resumeSim, saveAlertPhone, saveDevice, saveSim, setDeviceActive, setSimActive } from "./sms-devices";

const PAGE = "/super/sms/devices";
const values = (f: FormData) => Object.fromEntries([...f.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));

/** Add a phone (id null) or rename / change its deviceId. */
export async function saveDeviceAction(id: number | null, _prev: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const user = await assertPermission("super.manage");
  const p = parseDeviceForm(formData);
  if (!p.ok) return { errors: p.errors, values: values(formData), at: Date.now() };
  const r = await saveDevice(id, p.data, user.id);
  if (!r.ok) return { errors: r.errors, values: values(formData), at: Date.now() };
  revalidatePath(PAGE);
  return { done: true, at: Date.now() };
}

export async function saveSimAction(deviceId: number, _prev: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const user = await assertPermission("super.manage");
  const p = parseSimForm(formData);
  if (!p.ok) return { errors: p.errors, values: values(formData), at: Date.now() };
  const r = await saveSim(deviceId, p.data, user.id);
  if (!r.ok) return { errors: r.errors, values: values(formData), at: Date.now() };
  revalidatePath(PAGE);
  return { done: true, at: Date.now() };
}

export async function setDeviceActiveAction(id: number, isActive: boolean) {
  const user = await assertPermission("super.manage");
  await setDeviceActive(id, isActive, user.id);
  revalidatePath(PAGE);
}

export async function setSimActiveAction(id: number, isActive: boolean) {
  const user = await assertPermission("super.manage");
  await setSimActive(id, isActive, user.id);
  revalidatePath(PAGE);
}

export async function resumeSimAction(id: number) {
  const user = await assertPermission("super.manage");
  await resumeSim(id, user.id);
  revalidatePath(PAGE);
}

export async function saveAlertPhoneAction(_prev: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const user = await assertPermission("super.manage");
  const r = await saveAlertPhone(String(formData.get("alertPhone") ?? ""), user.id);
  if (!r.ok) return { errors: r.errors, values: values(formData), at: Date.now() };
  revalidatePath(PAGE);
  return { done: true, at: Date.now() };
}
