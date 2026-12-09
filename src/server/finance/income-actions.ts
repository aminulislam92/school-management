"use server";

// /admin/finance/income and /admin/finance/grants (T21.3): entering other income and voiding it
// (expense.manage: ADMIN, ACCOUNTANT), grants — add, close / reopen (finance.setup: ADMIN).
// A view-only school saves nothing.
import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { ensureHeads } from "./heads";
import { addGrant, addIncome, setGrantClosed, voidIncome } from "./income";
import { INCOME_FIELDS, parseGrantForm, parseIncomeForm, type IncomeValues } from "./income-schema";

export type IncomeFormState = { errors?: Record<string, string>; values?: IncomeValues; saved?: { id: number; receiptNo: string }; at?: number };
export type IncomeVoidState = { error?: string; at?: number };
export type GrantFormState = { errors?: Record<string, string>; values?: { title: string; giver: string; purpose: string }; saved?: boolean; at: number };

const refresh = () => {
  revalidatePath("/admin/finance/income");
  revalidatePath("/admin/finance/grants");
  revalidatePath("/admin/finance/accounts");
};

export async function addIncomeAction(_prev: IncomeFormState, formData: FormData): Promise<IncomeFormState> {
  const user = await assertPermission("expense.manage");
  const values = Object.fromEntries(INCOME_FIELDS.map((k) => [k, String(formData.get(k) ?? "")])) as IncomeValues;
  const parsed = parseIncomeForm(values, toDhakaYmd(new Date()));
  if (!parsed.ok) return { errors: parsed.errors, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await ensureHeads(sdb, school.id);
  const r = await addIncome(sdb, school.id, parsed.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refresh();
  // Ready for the next one of the same day: keep the date, method and account; empty the rest.
  return { saved: { id: r.id, receiptNo: r.receiptNo }, values: { ...values, amount: "", fromName: "", fromPhone: "", fromAddress: "", note: "" }, at: Date.now() };
}

export async function voidIncomeAction(_prev: IncomeVoidState, formData: FormData): Promise<IncomeVoidState> {
  const user = await assertPermission("expense.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await voidIncome(sdb, school.id, Number(formData.get("id")), String(formData.get("reason") ?? ""), user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  refresh();
  return { at: Date.now() };
}

export async function addGrantAction(_prev: GrantFormState, formData: FormData): Promise<GrantFormState> {
  const user = await assertPermission("finance.setup");
  const values = { title: String(formData.get("title") ?? ""), giver: String(formData.get("giver") ?? ""), purpose: String(formData.get("purpose") ?? "") };
  const parsed = parseGrantForm(values);
  if (!parsed.ok) return { errors: parsed.errors, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await addGrant(sdb, school.id, parsed.data, user.id);
  refresh();
  return { saved: true, at: Date.now() };
}

export async function closeGrantAction(formData: FormData) {
  const user = await assertPermission("finance.setup");
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return;
  const { school, sdb } = await getSchoolDb();
  await setGrantClosed(sdb, school.id, id, formData.get("closed") === "1", user.id);
  refresh();
}
