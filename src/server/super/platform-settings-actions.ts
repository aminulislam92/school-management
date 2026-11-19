"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { saveMaintenance } from "./maintenance";
import { parseMaintenanceForm, type MaintenanceFormError } from "./maintenance-schema";
import { savePdfCredit } from "./platform-settings";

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
