"use server";

// /admin/finance/accounts (T21.2): accounts (finance.setup: ADMIN), transfers between them
// (expense.manage: ADMIN, ACCOUNTANT), voiding a transfer (finance.setup). A view-only school saves nothing.
import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { addTransfer, saveAccount, voidTransfer } from "./accounts";
import { parseAccountForm, parseTransferForm, type AccountValues } from "./accounts-schema";

export type AccountFormState = { errors?: Record<string, string>; values?: AccountValues; saved?: boolean; at: number };
export type TransferFormState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: boolean; at: number };
export type TransferVoidState = { error?: string; at?: number };

const refresh = () => {
  revalidatePath("/admin/finance/accounts");
  revalidatePath("/admin/expenses");
};

export async function saveAccountAction(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const user = await assertPermission("finance.setup");
  const s = (k: string) => String(formData.get(k) ?? "");
  const values: AccountValues = {
    kind: s("kind"), name: s("name"), bankName: s("bankName"), branch: s("branch"), accountNo: "", // the number is never sent back
    openingBalance: s("openingBalance"), openingDate: s("openingDate"), methods: formData.getAll("methods").map(String), isActive: formData.get("isActive") === "on",
  };
  const parsed = parseAccountForm({ ...values, accountNo: s("accountNo") }, toDhakaYmd(new Date()));
  if (!parsed.ok) return { errors: parsed.errors, values, at: Date.now() };
  const id = Number(formData.get("id"));
  const { school, sdb } = await getSchoolDb();
  const r = await saveAccount(sdb, school.id, Number.isInteger(id) && id > 0 ? id : null, parsed.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refresh();
  return { saved: true, at: Date.now() };
}

export async function addTransferAction(_prev: TransferFormState, formData: FormData): Promise<TransferFormState> {
  const user = await assertPermission("expense.manage");
  const values = Object.fromEntries(["fromId", "toId", "amount", "date", "note"].map((k) => [k, String(formData.get(k) ?? "")])) as { fromId: string; toId: string; amount: string; date: string; note: string };
  const parsed = parseTransferForm(values, toDhakaYmd(new Date()));
  if (!parsed.ok) return { errors: parsed.errors, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await addTransfer(sdb, school.id, parsed.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refresh();
  return { saved: true, values: { ...values, amount: "", note: "" }, at: Date.now() };
}

export async function voidTransferAction(_prev: TransferVoidState, formData: FormData): Promise<TransferVoidState> {
  const user = await assertPermission("finance.setup");
  const { school, sdb } = await getSchoolDb();
  const r = await voidTransfer(sdb, school.id, Number(formData.get("id")), String(formData.get("reason") ?? ""), user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  refresh();
  return { at: Date.now() };
}
