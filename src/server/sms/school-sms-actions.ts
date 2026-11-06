"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { saveTemplate } from "./school-sms";
import { parseTemplateForm, TEMPLATE_KEYS, type TemplateKey } from "./template-schema";

export type TemplateState = { errors?: Record<string, string>; values?: Record<string, string>; done?: "saved" | "reset" | "unchanged"; at?: number };

/** One text's form. Buttons: intent=save, or intent=reset (back to the built-in text). */
export async function saveTemplateAction(_prev: TemplateState, formData: FormData): Promise<TemplateState> {
  const user = await assertPermission("sms.send");
  const { school, sdb } = await getSchoolDb();
  const values = { bodyBn: String(formData.get("bodyBn") ?? ""), bodyEn: String(formData.get("bodyEn") ?? "") };
  const at = Date.now();
  if (formData.get("intent") === "reset") {
    const key = String(formData.get("key") ?? "") as TemplateKey;
    if (!TEMPLATE_KEYS.includes(key)) return { errors: { form: "key" }, values, at };
    await saveTemplate(sdb, school.id, key, null, user.id);
    revalidatePath("/admin/sms/templates");
    return { done: "reset", at };
  }
  const p = parseTemplateForm(formData);
  if (!p.ok) return { errors: p.errors, values, at };
  const r = await saveTemplate(sdb, school.id, p.data.key, { bodyBn: p.data.bodyBn, bodyEn: p.data.bodyEn }, user.id);
  revalidatePath("/admin/sms/templates");
  return { done: r.changed ? "saved" : "unchanged", at };
}
