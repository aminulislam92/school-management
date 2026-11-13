"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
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
