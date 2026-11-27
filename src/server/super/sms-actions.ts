"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { parseGatewayForm, parseProviderForm, parseRoutingForm } from "./sms-schema";
import { saveGateway, saveProvider, saveRouting, sendTestSms } from "./sms-settings";

export type SmsFormState = { errors?: Record<string, string>; done?: boolean; detail?: string; parts?: number; values?: Record<string, string>; at?: number };

const values = (f: FormData, keys: string[]) => Object.fromEntries(keys.map((k) => [k, String(f.get(k) ?? "")]));

export async function saveProviderAction(_prev: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const user = await assertPermission("super.manage");
  // The API key is never sent back to the browser, not even after a failed save.
  const v = { ...values(formData, ["providerKey", "apiUrl", "senderId", "successText", "cost"]), isMasking: formData.get("isMasking") === "on" ? "on" : "" };
  const p = parseProviderForm(formData);
  if (!p.ok) return { errors: p.errors, values: v, at: Date.now() };
  const r = await saveProvider(p.data, user.id);
  if (!r.ok) return { errors: r.errors, values: v, at: Date.now() };
  revalidatePath("/super/sms");
  return { done: true, at: Date.now() };
}

export async function saveRoutingAction(_prev: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const user = await assertPermission("super.manage");
  const input = parseRoutingForm(formData);
  // What was chosen comes back either way: React resets the form after the action, and the
  // dropdowns must show these, not the values the page first opened with.
  const chosen = { primary: String(formData.get("primary") ?? ""), otp: String(formData.get("otp") ?? ""), fallback: formData.get("fallback") === "on" ? "on" : "" };
  if (!input) return { errors: { form: "routing" }, values: chosen, at: Date.now() };
  await saveRouting(input, user.id);
  revalidatePath("/super/sms");
  return { done: true, values: chosen, at: Date.now() };
}

export async function sendTestSmsAction(_prev: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const user = await assertPermission("super.manage");
  const v = values(formData, ["to", "body"]);
  const r = await sendTestSms(v.to, v.body, user.id);
  if (!r.ok) return { errors: { form: r.error }, detail: "detail" in r ? r.detail : undefined, values: v, at: Date.now() };
  return { done: true, parts: r.parts, values: v, at: Date.now() };
}

export async function saveGatewayAction(_prev: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const user = await assertPermission("super.manage");
  // Password and signing key are never sent back to the browser.
  const v = values(formData, ["gatewayUrl", "gatewayUser"]);
  const p = parseGatewayForm(formData);
  if (!p.ok) return { errors: p.errors, values: v, at: Date.now() };
  const r = await saveGateway(p.data, user.id);
  if (!r.ok) return { errors: r.errors, values: v, at: Date.now() };
  revalidatePath("/super/sms");
  return { done: true, at: Date.now() };
}
