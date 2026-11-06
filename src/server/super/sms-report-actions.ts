"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import type { SmsFormState } from "./sms-actions";
import { parsePackageForm, parsePriceForm, parseSellForm } from "./sms-report-schema";
import { listPackages, saveCreditPrice, savePackage, sellCredits, setPackageActive } from "./sms-report";

const values = (f: FormData) => Object.fromEntries([...f.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));

export async function saveCreditPriceAction(_prev: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const user = await assertPermission("super.manage");
  const p = parsePriceForm(formData);
  if (p === null) return { errors: { price: "price" }, values: values(formData), at: Date.now() };
  await saveCreditPrice(p, user.id);
  revalidatePath("/super/sms/report");
  return { done: true, at: Date.now() };
}

export async function savePackageAction(_prev: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const user = await assertPermission("super.manage");
  const p = parsePackageForm(formData);
  if (!p.ok) return { errors: p.errors, values: values(formData), at: Date.now() };
  await savePackage(p.data, user.id);
  revalidatePath("/super/sms/report");
  return { done: true, at: Date.now() };
}

export async function setPackageActiveAction(id: number, isActive: boolean) {
  const user = await assertPermission("super.manage");
  await setPackageActive(id, isActive, user.id);
  revalidatePath("/super/sms/report");
}

/** On a school's page: sell it credits (a package or custom), or correct its balance. */
export async function sellCreditsAction(schoolId: number, _prev: SmsFormState, formData: FormData): Promise<SmsFormState> {
  const user = await assertPermission("super.manage");
  const p = parseSellForm(formData, await listPackages(true));
  if (!p.ok) return { errors: p.errors, values: values(formData), at: Date.now() };
  const r = await sellCredits(schoolId, p.data, user.id);
  if (!r.ok) return { errors: { credits: r.error }, values: values(formData), at: Date.now() };
  revalidatePath(`/super/schools/${schoolId}`);
  revalidatePath("/super/sms/report");
  return { done: true, detail: String(r.balance), at: Date.now() };
}
