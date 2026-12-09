"use client";

// Other income (T21.3): the entry form (after saving: the receipt's number and a link to print it;
// the date, method and account stay for the next one) and voiding a wrong entry.
import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Ban, CheckCircle2, Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addIncomeAction, voidIncomeAction, type IncomeFormState, type IncomeVoidState } from "@/server/finance/income-actions";
import { ALL_METHODS } from "@/server/finance/accounts-schema";
import type { IncomeValues } from "@/server/finance/income-schema";

const box = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";
type Choice = { id: number; label: string };

export function IncomeForm({ initial, today, heads, accounts, grants, canSetUp }: { initial: IncomeValues; today: string; heads: Choice[]; accounts: Choice[]; grants: Choice[]; canSetUp: boolean }) {
  const t = useTranslations("financeIncome");
  const tm = useTranslations("receipt.methods");
  const [state, action, pending] = useActionState(addIncomeAction, {} as IncomeFormState);
  const v = state.values ?? initial;
  const err = state.errors ?? {};
  const msg = (f: string) => err[f] && <p className="text-xs text-destructive" role="alert">{t(`errors.${err[f]}`)}</p>;
  return (
    <form action={action} className="space-y-3" id="income-form" noValidate>
      {state.saved && (
        <p role="status" id="income-saved" className="flex flex-wrap items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />{t("saved", { no: state.saved.receiptNo })}
          <a href={`/api/pdf/income-receipt/${state.saved.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline"><Printer className="size-3.5" />{t("print")}</a>
        </p>
      )}
      <div key={state.at ?? 0} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="i-date">{t("fields.date")}</Label>
            <Input id="i-date" type="date" name="date" defaultValue={v.date} max={today} aria-invalid={!!err.date} />
            {msg("date")}
          </div>
          <div className="space-y-1">
            <Label htmlFor="i-amount">{t("fields.amount")}</Label>
            <Input id="i-amount" name="amount" inputMode="decimal" autoComplete="off" defaultValue={v.amount} aria-invalid={!!err.amount} className="text-right" />
            {msg("amount")}
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="i-head">{t("fields.head")}</Label>
          <select id="i-head" name="headId" defaultValue={v.headId} aria-invalid={!!err.headId} className={box}>
            <option value="">{t("pickHead")}</option>
            {heads.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
          </select>
          {msg("headId")}
          {canSetUp && <Link href="/admin/finance/heads" className="text-xs text-muted-foreground underline">{t("editHeads")}</Link>}
        </div>
        <div className="space-y-1">
          <Label htmlFor="i-from">{t("fields.fromName")}</Label>
          <Input id="i-from" name="fromName" maxLength={120} defaultValue={v.fromName} placeholder={t("ph.fromName")} aria-invalid={!!err.fromName} />
          {msg("fromName")}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="i-phone">{t("fields.fromPhone")}</Label>
            <Input id="i-phone" name="fromPhone" inputMode="tel" maxLength={20} defaultValue={v.fromPhone} aria-invalid={!!err.fromPhone} />
            {msg("fromPhone")}
          </div>
          <div className="space-y-1">
            <Label htmlFor="i-method">{t("fields.method")}</Label>
            <select id="i-method" name="method" defaultValue={v.method} className={box}>
              {ALL_METHODS.map((m) => <option key={m} value={m}>{tm(m)}</option>)}
            </select>
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="i-address">{t("fields.fromAddress")}</Label>
          <Input id="i-address" name="fromAddress" maxLength={200} defaultValue={v.fromAddress} />
        </div>
        {accounts.length > 1 && (
          <div className="space-y-1">
            <Label htmlFor="i-account">{t("fields.account")}</Label>
            <select id="i-account" name="accountId" defaultValue={v.accountId} aria-invalid={!!err.accountId} className={box}>
              <option value="">{t("accountByMethod")}</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
            {msg("accountId")}
          </div>
        )}
        {grants.length > 0 && (
          <div className="space-y-1">
            <Label htmlFor="i-grant">{t("fields.grant")}</Label>
            <select id="i-grant" name="grantId" defaultValue={v.grantId} aria-invalid={!!err.grantId} className={box}>
              <option value="">{t("noGrant")}</option>
              {grants.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
            {msg("grantId")}
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor="i-note">{t("fields.note")}</Label>
          <Input id="i-note" name="note" maxLength={300} defaultValue={v.note} />
        </div>
      </div>
      {msg("form")}
      <Button type="submit" disabled={pending} id="income-submit"><Plus className="size-4" />{pending ? t("saving") : t("add")}</Button>
    </form>
  );
}

export function VoidIncome({ id }: { id: number }) {
  const t = useTranslations("financeIncome");
  const [state, formAction, pending] = useActionState(voidIncomeAction, {} as IncomeVoidState);
  return (
    <details className="print:hidden" open={state.error ? true : undefined} data-void-income={id}>
      <summary className="cursor-pointer text-xs text-muted-foreground hover:text-destructive">{t("void")}</summary>
      <form action={formAction} className="mt-1 flex gap-1" noValidate>
        <input type="hidden" name="id" value={id} />
        <Input name="reason" placeholder={t("voidReason")} maxLength={200} className="h-7 w-40 text-xs" aria-invalid={!!state.error} />
        <Button type="submit" size="sm" variant="destructive" disabled={pending}><Ban className="size-3.5" />{t("voidConfirm")}</Button>
      </form>
      {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
    </details>
  );
}
