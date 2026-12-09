"use server";

// /admin/finance/budget (T21.5): saving the year's budget and copying last year's (finance.setup).
// A view-only school saves nothing.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { copyBudget, saveBudget } from "./budget";
import { parseBudgetForm } from "./budget-rules";

export type BudgetFormState = { errors?: number[]; values?: Record<string, string>; saved?: number; at: number };

const fyOf = (f: FormData) => {
  const fy = Number(f.get("fy"));
  return Number.isInteger(fy) && fy >= 2000 && fy <= 2100 ? fy : null;
};

export async function saveBudgetAction(_prev: BudgetFormState, formData: FormData): Promise<BudgetFormState> {
  const user = await assertPermission("finance.setup");
  const fy = fyOf(formData);
  const entries = [...formData.entries()].filter((e): e is [string, string] => typeof e[1] === "string" && e[0].startsWith("b-"));
  if (!fy) return { errors: [], at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const heads = await sdb.financeHead.findMany({ select: { id: true } });
  const parsed = parseBudgetForm(entries, new Set(heads.map((h) => h.id)));
  if (!parsed.ok) return { errors: parsed.errors, values: Object.fromEntries(entries), at: Date.now() };
  const n = await saveBudget(sdb, school.id, fy, parsed.data, user.id);
  revalidatePath("/admin/finance/budget");
  return { saved: n, at: Date.now() };
}

export async function copyBudgetAction(formData: FormData) {
  const user = await assertPermission("finance.setup");
  const fy = fyOf(formData);
  if (!fy) return;
  const { school, sdb } = await getSchoolDb();
  await copyBudget(sdb, school.id, fy, user.id);
  revalidatePath("/admin/finance/budget");
}
