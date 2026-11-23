"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { saveMaintenance } from "./maintenance";
import { parseMaintenanceForm, type MaintenanceFormError } from "./maintenance-schema";
import { type CodeKind, type CodeMinutes, parseCodeMinutes } from "./code-rules";
import { saveCodeMinutes, savePdfCredit } from "./platform-settings";

export type PdfCreditState = { error?: "long" | "html"; done?: boolean; value?: string; at?: number };

export async function savePdfCreditAction(_prev: PdfCreditState, formData: FormData): Promise<PdfCreditState> {
  const user = await assertPermission("super.manage");
  const value = String(formData.get("pdfCredit") ?? "");
  const r = await savePdfCredit(value, user.id);
  if (!r.ok) return { error: r.error, value, at: Date.now() };
  revalidatePath("/super/settings");
  return { done: true, at: Date.now() };
}

export type MaintenanceState = {
  error?: MaintenanceFormError;
  done?: boolean;
  values?: { on: boolean; note: string; until: string };
  at?: number;
};

/** Maintenance mode on/off (T7.10). Schools' sites follow within ~10 seconds. */
export async function saveMaintenanceAction(_prev: MaintenanceState, formData: FormData): Promise<MaintenanceState> {
  const user = await assertPermission("super.manage");
  const get = (name: string) => (formData.get(name) as string | null) ?? null;
  const r = parseMaintenanceForm(get);
  if (!r.ok) {
    return { error: r.error, values: { on: get("on") === "on", note: get("note") ?? "", until: get("until") ?? "" }, at: Date.now() };
  }
  await saveMaintenance(r.value, user.id);
  revalidatePath("/super/settings");
  return { done: true, at: Date.now() };
}

export type CodeMinutesState = { error?: CodeKind; done?: boolean; values?: Record<CodeKind, string>; at?: number };

/** How long a login code and a password reset code stay valid (T14.7); codes already sent keep theirs. */
export async function saveCodeMinutesAction(_prev: CodeMinutesState, formData: FormData): Promise<CodeMinutesState> {
  const user = await assertPermission("super.manage");
  const get = (name: CodeKind) => (formData.get(name) as string | null) ?? null;
  const r = parseCodeMinutes(get);
  if (!r.ok) return { error: r.error, values: { otp: get("otp") ?? "", reset: get("reset") ?? "" }, at: Date.now() };
  await saveCodeMinutes(r.value satisfies CodeMinutes, user.id);
  revalidatePath("/super/settings");
  return { done: true, at: Date.now() };
}
