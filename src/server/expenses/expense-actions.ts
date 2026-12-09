"use server";

import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { ensureHeads, expenseHeadNamed } from "@/server/finance/heads";
import { notify } from "@/server/notifications/notify";
import { budgetAlert } from "@/server/finance/budget";
import { EXPENSE_FIELDS, needsApproval, parseExpenseForm, type ExpenseValues } from "./expense-schema";
import { addExpense, approvalLimit, decideExpense, voidExpense } from "./expenses";

export type ExpenseFormState = { errors?: Record<string, string>; values?: ExpenseValues; saved?: { category: string; amount: string; id: number; pending: boolean }; at?: number };
export type ExpenseVoidState = { error?: string; at?: number };
export type ExpenseDecideState = { error?: string; at?: number };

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
  // T21.4: from a grant's money (an open grant of this school)
  const grantId = Number(formData.get("grantId") || 0);
  const grant = grantId > 0 ? await sdb.financeGrant.findFirst({ where: { id: grantId, isClosed: false }, select: { id: true, title: true } }) : null;
  if (grantId > 0 && !grant) return { errors: { grantId: "grant" }, values, at: Date.now() };
  // T21.4: over the school's limit it waits for an approver (unless the one entering it approves)
  const pending = needsApproval(r.data.amount, await approvalLimit(sdb), can(user.roles, "finance.approve"));
  const id = await addExpense(sdb, school.id, r.data, user.id, head.id, account?.id ?? null, { grantId: grant?.id ?? null, grant: grant?.title ?? null, approval: pending ? "PENDING" : "APPROVED" });
  if (!pending) await budgetAlert(sdb, school.id, head.id, r.data.date); // T21.5
  if (pending) {
    await notify(sdb, { schoolId: school.id, to: { permission: "finance.approve" }, kind: "expense.pending", params: { category: head.nameBn, amount: r.data.amount }, link: "/admin/expenses#pending", refKey: `expense:${id}:pending` });
  }
  revalidatePath("/admin/expenses");
  // Ready for the next bill of the same day: keep the date and method, empty the rest.
  return { saved: { category: r.data.category, amount: r.data.amount, id, pending }, values: { ...values, category: "", description: "", amount: "", voucherNo: "" }, at: Date.now() };
}

export async function voidExpenseAction(_prev: ExpenseVoidState, formData: FormData): Promise<ExpenseVoidState> {
  const user = await assertPermission("expense.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await voidExpense(sdb, school.id, Number(formData.get("id")), String(formData.get("reason") ?? ""), user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath("/admin/expenses");
  return { at: Date.now() };
}

/** T21.4: an approver's answer (approve with a resolution number, or refuse with a reason); the one who entered it hears. */
export async function decideExpenseAction(_prev: ExpenseDecideState, formData: FormData): Promise<ExpenseDecideState> {
  const user = await assertPermission("finance.approve");
  const { school, sdb } = await getSchoolDb();
  const id = Number(formData.get("id"));
  const approve = formData.get("decision") === "approve";
  const r = await decideExpense(sdb, school.id, id, approve ? { approve: true, resolutionNo: String(formData.get("resolutionNo") ?? "") } : { approve: false, reason: String(formData.get("reason") ?? "") }, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  if (approve) {
    const e = await sdb.expense.findFirst({ where: { id }, select: { headId: true, date: true } });
    if (e) await budgetAlert(sdb, school.id, e.headId, e.date.toISOString().slice(0, 10)); // T21.5
  }
  if (r.createdById !== user.id) {
    await notify(sdb, { schoolId: school.id, to: { userIds: [r.createdById] }, kind: "expense.decided", params: { decision: approve ? "approved" : "rejected" }, link: "/admin/expenses", refKey: `expense:${id}:decided` });
  }
  revalidatePath("/admin/expenses");
  revalidatePath("/admin/finance/accounts");
  return { at: Date.now() };
}
