"use client";

// /admin/finance/accounts (T21.2): an account's form (add / change), the transfer form, voiding a
// transfer. Selects and boxes stay uncontrolled (defaultValue): the form resets after a save.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRightLeft, Ban, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addTransferAction, saveAccountAction, voidTransferAction, type AccountFormState, type TransferFormState, type TransferVoidState } from "@/server/finance/accounts-actions";
import { ACCOUNT_KINDS, ALL_METHODS, type AccountValues } from "@/server/finance/accounts-schema";

const box = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export type AccountFormInitial = AccountValues & { id: number | null; last4: string | null };

/** Adding (no id) or changing an account; closed behind a button until asked for. */
export function AccountForm({ initial, today }: { initial: AccountFormInitial; today: string }) {
  const t = useTranslations("financeAccounts");
  const tm = useTranslations("receipt.methods");
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(saveAccountAction, { at: 0 } as AccountFormState);
  const v = state.saved ? initial : (state.values ?? initial);
  const err = state.errors ?? {};
  const msg = (f: string) => {
    const e = err[f];
    if (!e) return null;
    const [key, method] = e.split(":");
    return <p className="text-xs text-destructive" role="alert">{t(`errors.${key}`, { method: method ? tm(method) : "" })}</p>;
  };
  const idp = initial.id ? `a${initial.id}` : "anew";
  if (!open && !state.errors) {
    return (
      <Button type="button" size="sm" variant={initial.id ? "ghost" : "default"} onClick={() => setOpen(true)} data-open-account={initial.id ?? "new"}>
        {initial.id ? <><Pencil className="size-4" />{t("edit")}</> : <><Plus className="size-4" />{t("add")}</>}
      </Button>
    );
  }
  return (
    <form action={action} key={state.at} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2" id={`account-form-${idp}`} noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="space-y-1">
        <Label htmlFor={`${idp}-kind`}>{t("fields.kind")}</Label>
        <select id={`${idp}-kind`} name="kind" defaultValue={v.kind || "BANK"} className={box}>
          {ACCOUNT_KINDS.map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-name`}>{t("fields.name")}</Label>
        <Input id={`${idp}-name`} name="name" defaultValue={v.name} maxLength={80} placeholder={t("ph.name")} aria-invalid={!!err.name} />
        {msg("name")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-bank`}>{t("fields.bankName")}</Label>
        <Input id={`${idp}-bank`} name="bankName" defaultValue={v.bankName} maxLength={80} placeholder={t("ph.bankName")} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-branch`}>{t("fields.branch")}</Label>
        <Input id={`${idp}-branch`} name="branch" defaultValue={v.branch} maxLength={80} />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={`${idp}-no`}>{t("fields.accountNo")}</Label>
        <Input id={`${idp}-no`} name="accountNo" inputMode="numeric" autoComplete="off" maxLength={34} placeholder={initial.last4 ? t("ph.accountNoKeep", { last4: initial.last4 }) : t("ph.accountNo")} aria-invalid={!!err.accountNo} className="font-mono" />
        <p className="text-xs text-muted-foreground">{t("accountNoHint")}</p>
        {msg("accountNo")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-opening`}>{t("fields.openingBalance")}</Label>
        <Input id={`${idp}-opening`} name="openingBalance" inputMode="decimal" defaultValue={v.openingBalance} className="text-right" aria-invalid={!!err.openingBalance} />
        {msg("openingBalance")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-openingDate`}>{t("fields.openingDate")}</Label>
        <Input id={`${idp}-openingDate`} name="openingDate" type="date" max={today} defaultValue={v.openingDate} aria-invalid={!!err.openingDate} />
        {msg("openingDate")}
      </div>
      <fieldset className="space-y-1 sm:col-span-2">
        <legend className="text-sm font-medium">{t("fields.methods")}</legend>
        <p className="text-xs text-muted-foreground">{t("methodsHint")}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {ALL_METHODS.map((m) => (
            <label key={m} className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="methods" value={m} defaultChecked={v.methods.includes(m)} className="size-4 accent-primary" />{tm(m)}</label>
          ))}
        </div>
        {msg("methods")}
      </fieldset>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isActive" defaultChecked={v.isActive} className="size-4 accent-primary" />{t("fields.isActive")}</label>
      <div className="flex items-center justify-end gap-2 sm:col-span-1">
        {msg("form")}
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>{t("cancel")}</Button>
        <Button type="submit" size="sm" disabled={pending}>{t("save")}</Button>
      </div>
    </form>
  );
}

/** Money moved between two accounts (cash to the bank, the bank to cash). */
export function TransferForm({ accounts, today }: { accounts: { id: number; label: string }[]; today: string }) {
  const t = useTranslations("financeAccounts");
  const [state, action, pending] = useActionState(addTransferAction, { at: 0 } as TransferFormState);
  const v = state.values ?? { fromId: "", toId: "", amount: "", date: today, note: "" };
  const err = state.errors ?? {};
  const msg = (f: string) => err[f] && <p className="text-xs text-destructive" role="alert">{t(`errors.${err[f]}`)}</p>;
  return (
    <form action={action} className="space-y-3" id="transfer-form" noValidate>
      {state.saved && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("transferSaved")}</p>}
      <div key={state.at} className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="tr-from">{t("fields.from")}</Label>
          <select id="tr-from" name="fromId" defaultValue={v.fromId} className={box} aria-invalid={!!err.fromId}>
            <option value="">—</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
          {msg("fromId")}
        </div>
        <div className="space-y-1">
          <Label htmlFor="tr-to">{t("fields.to")}</Label>
          <select id="tr-to" name="toId" defaultValue={v.toId} className={box} aria-invalid={!!err.toId}>
            <option value="">—</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
          {msg("toId")}
        </div>
        <div className="space-y-1">
          <Label htmlFor="tr-amount">{t("fields.amount")}</Label>
          <Input id="tr-amount" name="amount" inputMode="decimal" defaultValue={v.amount} className="text-right" aria-invalid={!!err.amount} />
          {msg("amount")}
        </div>
        <div className="space-y-1">
          <Label htmlFor="tr-date">{t("fields.date")}</Label>
          <Input id="tr-date" name="date" type="date" max={today} defaultValue={v.date} aria-invalid={!!err.date} />
          {msg("date")}
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="tr-note">{t("fields.note")}</Label>
          <Input id="tr-note" name="note" maxLength={200} defaultValue={v.note} placeholder={t("ph.note")} />
        </div>
      </div>
      <Button type="submit" disabled={pending}><ArrowRightLeft className="size-4" />{t("transfer")}</Button>
    </form>
  );
}

export function VoidTransfer({ id }: { id: number }) {
  const t = useTranslations("financeAccounts");
  const [state, formAction, pending] = useActionState(voidTransferAction, {} as TransferVoidState);
  return (
    <details open={state.error ? true : undefined} data-void-transfer={id}>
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
