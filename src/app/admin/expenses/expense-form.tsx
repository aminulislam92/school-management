"use client";

// Adding an expense (US-6.9). After saving, the date and method stay for the next bill.
import { useActionState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ExpenseFormState } from "@/server/expenses/expense-actions";
import { VoucherButton } from "./expense-approval";
import type { ExpenseValues } from "@/server/expenses/expense-schema";
import { PAYMENT_METHODS } from "@/server/services/payments";

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function ExpenseForm({
  action, initial, today, heads, canSetUp, accounts, grants, limit,
}: { action: (prev: ExpenseFormState, formData: FormData) => Promise<ExpenseFormState>; initial: ExpenseValues; today: string; heads: { value: string; label: string }[]; canSetUp: boolean; accounts: { id: number; label: string }[]; grants: { id: number; label: string }[]; limit: string | null }) {
  const t = useTranslations("expenses");
  const tm = useTranslations("receipt.methods");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? initial;
  const err = state.errors ?? {};
  const msg = (f: string) => err[f] && <p className="text-xs text-destructive">{t(`errors.${err[f]}`)}</p>;

  return (
    <form action={formAction} className="space-y-3" id="expense-form" noValidate>
      {state.saved && (
        <p role="status" id="expense-saved" className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
          {t("saved", { category: state.saved.category, amount: `৳${format.number(Number(state.saved.amount), { maximumFractionDigits: 2 })}` })}
          {state.saved.pending && <span className="text-amber-700 dark:text-amber-400"> {t("approval.sentForApproval")}</span>}
        </p>
      )}
      {state.saved && <div className="text-xs">{t("voucher.addNow")} <VoucherButton expenseId={state.saved.id} url={null} /></div>}
      <div key={state.at ?? 0} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="e-date">{t("date")}</Label>
            <Input id="e-date" type="date" name="date" defaultValue={v.date} max={today} aria-invalid={!!err.date} />
            {msg("date")}
          </div>
          <div className="space-y-1">
            <Label htmlFor="e-amount">{t("amount")}</Label>
            <Input id="e-amount" name="amount" inputMode="decimal" autoComplete="off" defaultValue={v.amount} aria-invalid={!!err.amount} className="text-right" />
            {msg("amount")}
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="e-category">{t("category")}</Label>
          {/* T21.1: one of the school's expense heads (uncontrolled: the form resets after saving) */}
          <select id="e-category" name="category" defaultValue={v.category} aria-invalid={!!err.category} className={selectClass}>
            <option value="">{t("pickHead")}</option>
            {heads.map((h) => (
              <option key={h.value} value={h.value}>
                {h.label}
              </option>
            ))}
          </select>
          {msg("category")}
          {canSetUp && <Link href="/admin/finance/heads" className="text-xs text-muted-foreground underline">{t("editHeads")}</Link>}
        </div>
        <div className="space-y-1">
          <Label htmlFor="e-description">{t("description")}</Label>
          <Input id="e-description" name="description" maxLength={200} defaultValue={v.description} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="e-method">{t("method")}</Label>
            <select id="e-method" name="method" defaultValue={v.method} aria-invalid={!!err.method} className={selectClass}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {tm(m)}
                </option>
              ))}
            </select>
          </div>
          {grants.length > 0 && (
            <div className="col-span-2 space-y-1">
              <Label htmlFor="e-grant">{t("grant")}</Label>
              <select id="e-grant" name="grantId" defaultValue="" aria-invalid={!!err.grantId} className={selectClass}>
                <option value="">{t("noGrant")}</option>
                {grants.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </select>
              {msg("grantId")}
            </div>
          )}
          {accounts.length > 1 && (
            <div className="col-span-2 space-y-1">
              <Label htmlFor="e-account">{t("account")}</Label>
              <select id="e-account" name="accountId" defaultValue="" aria-invalid={!!err.accountId} className={selectClass}>
                <option value="">{t("accountByMethod")}</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
              {msg("accountId")}
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="e-voucher">{t("voucherNo")}</Label>
            <Input id="e-voucher" name="voucherNo" maxLength={40} defaultValue={v.voucherNo} className="font-mono" />
          </div>
        </div>
      </div>
      {limit && <p className="text-xs text-muted-foreground">{t("approval.limitHint", { amount: `৳${format.number(Number(limit), { maximumFractionDigits: 2 })}` })}</p>}
      <Button type="submit" disabled={pending} id="expense-submit">
        <Plus className="size-4" />
        {pending ? t("saving") : t("add")}
      </Button>
    </form>
  );
}
