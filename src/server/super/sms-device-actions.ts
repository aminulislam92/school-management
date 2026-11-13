"use server";

import { revalidatePath } from "next/cache";
import { normalizeBdPhone } from "@/lib/bangla";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { sendViaGateway } from "@/server/sms/drivers/gateway";
import { pollGatewayMessages, syncGatewayDevices } from "@/server/sms/gateway-poll";
import { runSmsQueue } from "@/server/sms/runner";
import { assertPermission } from "@/server/auth/dal";
import type { SmsFormState } from "./sms-actions";
import { parseDeviceForm, parseSimForm } from "./sms-device-schema";
import { removeDevice, removeSim, resumeSim, saveAlertPhone, saveDevice, saveSim, setDeviceActive, setSimActive } from "./sms-devices";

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

export type RemoveState = { error?: "notFound" | "history"; at?: number };

/** Remove a phone that never carried an SMS (one with history: switch it off instead). */
export async function removeDeviceAction(id: number): Promise<RemoveState> {
  const user = await assertPermission("super.manage");
  const r = await removeDevice(id, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(PAGE);
  return { at: Date.now() };
}

export async function removeSimAction(id: number): Promise<RemoveState> {
  const user = await assertPermission("super.manage");
  const r = await removeSim(id, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(PAGE);
  return { at: Date.now() };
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

// ── Checking the phones (works without the webhook, e.g. on localhost) ──

export type GatewayCheckState = {
  error?: string;
  detail?: string;
  phones?: { id: string; name: string; lastSeen: string | null; known: boolean }[];
  report?: Record<string, number>;
  sent?: string; // the service's id for a test SMS handed to a phone
  at?: number;
};

/** Ask the service which phones the account has and when each was last seen; update ours. */
export async function checkGatewayAction(): Promise<GatewayCheckState> {
  await assertPermission("super.manage");
  const r = await syncGatewayDevices();
  if (!r.ok) return { error: r.error === "account" ? "account" : "service", detail: r.error, at: Date.now() };
  await pollGatewayMessages();
  revalidatePath(PAGE);
  return { phones: r.phones, at: Date.now() };
}

/** Run the SMS queue now (what the every-minute job does): useful where no scheduler runs, e.g. on a developer's computer. */
export async function runQueueNowAction(): Promise<GatewayCheckState> {
  await assertPermission("super.manage");
  const now = new Date();
  await syncGatewayDevices();
  const polled = await pollGatewayMessages(now);
  const report = await runSmsQueue(now);
  revalidatePath(PAGE);
  return { report: { ...report, statusChecked: polled.checked, statusChanged: polled.changed }, at: Date.now() };
}

/** A test SMS straight through one SIM of one phone (not through the queue, no school's credits). */
export async function testSimAction(simId: number, _prev: GatewayCheckState, formData: FormData): Promise<GatewayCheckState> {
  const user = await assertPermission("super.manage");
  const to = normalizeBdPhone(String(formData.get("to") ?? ""));
  if (!to) return { error: "phone", at: Date.now() };
  const sim = await db.smsGatewaySim.findUnique({ where: { id: simId }, select: { slot: true, device: { select: { externalId: true, name: true } } } });
  if (!sim) return { error: "notFound", at: Date.now() };
  const body = `Test SMS from ${sim.device.name} SIM ${sim.slot}`;
  const r = await sendViaGateway({ id: 0, to, body, parts: 1, purpose: "SYSTEM" }, { externalId: sim.device.externalId, slot: sim.slot });
  await audit(db, { schoolId: null, userId: user.id, action: "TEST_SMS", entity: "SmsGatewaySim", entityId: simId, after: { to, ok: r.ok, error: r.ok ? null : r.error } });
  return r.ok ? { sent: r.externalId ?? "", at: Date.now() } : { error: "service", detail: r.error, at: Date.now() };
}
