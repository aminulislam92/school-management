"use server";

import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { EXPENSE_FIELDS, parseExpenseForm, type ExpenseValues } from "./expense-schema";
import { addExpense, voidExpense } from "./expenses";
import { ensureHeads, expenseHeadNamed } from "@/server/finance/heads";

export type ExpenseFormState = { errors?: Record<string, string>; values?: ExpenseValues; saved?: { category: string; amount: string }; at?: number };
export type ExpenseVoidState = { error?: string; at?: number };

export async function addExpenseAction(_prev: ExpenseFormState, formData: FormData): Promise<ExpenseFormState> {
  const user = await assertPermission("expense.manage");
  const { school, sdb } = await getSchoolDb();
  const values = Object.fromEntries(EXPENSE_FIELDS.map((k) => [k, String(formData.get(k) ?? "")])) as ExpenseValues;
  const r = parseExpenseForm(values, toDhakaYmd(new Date()));
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  // T21.1: the category is one of the school's switched-on expense heads
  await ensureHeads(sdb, school.id);
  const head = await expenseHeadNamed(sdb, r.data.category);
  if (!head) return { errors: { category: "category" }, values, at: Date.now() };
  // T21.2: the account it was paid from (empty: the account that takes its method)
  const accountId = Number(formData.get("accountId") || 0);
  const account = accountId > 0 ? await sdb.financeAccount.findFirst({ where: { id: accountId, isActive: true }, select: { id: true } }) : null;
  if (accountId > 0 && !account) return { errors: { accountId: "account" }, values, at: Date.now() };
  await addExpense(sdb, school.id, r.data, user.id, head.id, account?.id ?? null);
  revalidatePath("/admin/expenses");
  // Ready for the next bill of the same day: keep the date and method, empty the rest.
  return { saved: { category: r.data.category, amount: r.data.amount }, values: { ...values, category: "", description: "", amount: "", voucherNo: "" }, at: Date.now() };
}

export async function voidExpenseAction(_prev: ExpenseVoidState, formData: FormData): Promise<ExpenseVoidState> {
  const user = await assertPermission("expense.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await voidExpense(sdb, school.id, Number(formData.get("id")), String(formData.get("reason") ?? ""), user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath("/admin/expenses");
  return { at: Date.now() };
}
