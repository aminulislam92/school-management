"use client";

// Taking the money (US-6.6). Tick the months, the amount fills in by itself (type less for a
// part payment), pick how it was paid. The table shows, while typing, where the money will go:
// late fees first, then the oldest month — the same function the server uses
// (src/server/services/payments.ts), so the screen and the receipt always agree.
// "Months in advance" shows the months to come of this session: ticked ones are billed and paid
// now, and only in full (the amount is then fixed).
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { CalendarPlus, CheckCircle2, HandCoins, Printer } from "lucide-react";
import { AutoSmsNote } from "@/components/auto-sms-note";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { parseAmount } from "@/lib/money";
import type { CollectFormValues, CollectState } from "@/server/fees/collect-actions";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { PAYMENT_METHODS, allocatePayment } from "@/server/services/payments";

/** `advanceKey`: a month to come, not billed yet ("feeTypeId:YYYY-MM"); its id is negative (screen only). */
export type CollectInvoice = { id: number; title: string; dueDate: string; lateDue: string; feeDue: string; due: string; upcoming?: boolean; advanceKey?: string };

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function CollectForm({ action, invoices, advance = [], today }: { action: (prev: CollectState, formData: FormData) => Promise<CollectState>; invoices: CollectInvoice[]; advance?: CollectInvoice[]; today: string }) {
  const t = useTranslations("feeCollect");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  const money = (m: string) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`;
  // New numbers after a payment (or someone else's) give fresh fields; after "changed" they
  // start from the new figures instead of what was typed.
  const sig = [...invoices.map((i) => `${i.id}:${i.due}`), ...advance.map((a) => a.advanceKey)].join(",");

  return (
    <form action={formAction} noValidate id="collect-form" className="space-y-4">
      {state.receipt && (
        <p role="status" id="collected" className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-600/30 bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="size-4" />
          {t("collected", { amount: money(state.receipt.amount), months: state.receipt.months })}
          <Link href={`/admin/fees/payments/${state.receipt.paymentId}`} className="font-mono font-semibold underline" id="receipt-no">
            {state.receipt.receiptNo}
          </Link>
          <a href={`/api/pdf/receipt/${state.receipt.paymentId}`} target="_blank" rel="noopener" className="ml-auto inline-flex items-center gap-1 font-medium underline" id="receipt-pdf">
            <Printer className="size-4" />
            {t("printA4")}
          </a>
          <a href={`/api/pdf/receipt/${state.receipt.paymentId}?size=a5`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium underline">
            {t("printA5")}
          </a>
          <a href={`/api/pdf/receipt/${state.receipt.paymentId}?size=thermal`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium underline">
            {t("printThermal")}
          </a>
        </p>
      )}
      {state.receipt && <AutoSmsNote sms={state.sms} kind="receipt" />}
      {invoices.length === 0 && advance.length === 0 ? (
        <p id="nothing-due" className="rounded-md border p-6 text-center text-sm text-muted-foreground">
          {t("nothingDue")}
        </p>
      ) : (
        <Fields key={`${state.at ?? 0}|${sig}`} invoices={invoices} advance={advance} values={state.error === "changed" ? undefined : state.values} today={today} pending={pending} error={state.error} />
      )}
      {state.error && (
        <p role="alert" id="collect-error" className="text-sm text-destructive">
          {t(`errors.${state.error}`, { due: money(state.due ?? "0") })}
        </p>
      )}
    </form>
  );
}

function Fields({ invoices, advance, values, today, pending, error }: { invoices: CollectInvoice[]; advance: CollectInvoice[]; values?: CollectFormValues; today: string; pending: boolean; error?: string }) {
  const t = useTranslations("feeCollect");
  const format = useFormatter();
  const money = (m: string) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`;
  const rows = [...invoices, ...advance];
  const sumOf = (ids: number[]) => fromPaisa(rows.filter((i) => ids.includes(i.id)).reduce((s, i) => s + toPaisa(i.due), 0));
  const typeable = (m: string) => m.replace(/\.00$/, ""); // "2400", not "2400.00"

  const [chosen, setChosen] = useState<number[]>(() => {
    if (values) {
      const ids = invoices.map((i) => i.id);
      return [...values.invoiceIds.filter((id) => ids.includes(id)), ...advance.filter((a) => values.advance.includes(a.advanceKey!)).map((a) => a.id)];
    }
    return invoices.filter((i) => !i.upcoming).map((i) => i.id); // a month to come: only when ticked
  });
  const [showAdvance, setShowAdvance] = useState(() => invoices.length === 0 || chosen.some((id) => id < 0));
  const anyAdvance = chosen.some((id) => id < 0);
  const [amount, setAmount] = useState(() => values?.amount ?? typeable(sumOf(chosen)));
  const [method, setMethod] = useState(values?.method ?? "CASH");

  const toggle = (id: number, on: boolean) => {
    const next = on ? [...chosen, id] : chosen.filter((x) => x !== id);
    setChosen(next);
    setAmount(typeable(sumOf(next))); // a new choice: the full amount again
  };

  const chosenTotal = sumOf(chosen);
  const typed = parseAmount(anyAdvance ? chosenTotal : amount); // in advance: always the full amount
  const plan = typed ? allocatePayment(rows.filter((i) => chosen.includes(i.id)), typed) : null;
  const goes = new Map(plan?.ok ? plan.allocations.map((a) => [a.invoiceId, a.amount]) : []);
  const left = typed && plan?.ok ? fromPaisa(toPaisa(chosenTotal) - toPaisa(typed)) : null;

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-md border">
        <Table id="dues">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <span className="sr-only">{t("choose")}</span>
              </TableHead>
              <TableHead>{t("invoice")}</TableHead>
              <TableHead>{t("dueDate")}</TableHead>
              <TableHead className="text-right">{t("fee")}</TableHead>
              <TableHead className="text-right">{t("lateFee")}</TableHead>
              <TableHead className="text-right">{t("due")}</TableHead>
              <TableHead className="text-right">{t("goesNow")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...invoices, ...(showAdvance ? advance : [])].map((i) => {
              const late = i.dueDate < today;
              return (
                <TableRow key={i.id} data-invoice={i.advanceKey ? undefined : i.id} data-advance={i.advanceKey} className={i.upcoming ? "bg-sky-50/60 dark:bg-sky-950/20" : undefined}>
                  <TableCell>
                    <input
                      type="checkbox"
                      name={i.advanceKey ? "advance" : "invoice"}
                      value={i.advanceKey ?? i.id}
                      defaultChecked={chosen.includes(i.id)}
                      onChange={(e) => toggle(i.id, e.target.checked)}
                      aria-label={i.title}
                      className="size-4 accent-primary"
                    />
                  </TableCell>
                  <TableCell className="font-medium">
                    {i.title}
                    {i.upcoming && <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-normal text-sky-800 dark:bg-sky-900 dark:text-sky-200">{t("advanceBadge")}</span>}
                  </TableCell>
                  <TableCell className={late ? "text-amber-700 dark:text-amber-400" : undefined}>
                    {format.dateTime(new Date(`${i.dueDate}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{money(i.feeDue)}</TableCell>
                  <TableCell className="text-right tabular-nums">{Number(i.lateDue) > 0 ? money(i.lateDue) : "—"}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{money(i.due)}</TableCell>
                  <TableCell className="text-right tabular-nums text-emerald-700 dark:text-emerald-400" data-goes>
                    {goes.has(i.id) ? money(goes.get(i.id)!) : "—"}
                  </TableCell>
                </TableRow>
              );
            })}
            {advance.length > 0 && !showAdvance && (
              <TableRow>
                <TableCell />
                <TableCell colSpan={6}>
                  <button type="button" onClick={() => setShowAdvance(true)} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline" id="show-advance">
                    <CalendarPlus className="size-4" />
                    {t("showAdvance", { n: advance.length })}
                  </button>
                </TableCell>
              </TableRow>
            )}
            <TableRow className="font-medium">
              <TableCell />
              <TableCell colSpan={4}>{t("chosenTotal", { n: chosen.length })}</TableCell>
              <TableCell className="text-right tabular-nums" id="chosen-total">
                {money(chosenTotal)}
              </TableCell>
              <TableCell />
            </TableRow>
          </TableBody>
        </Table>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-2">
          <Label htmlFor="c-amount">{t("amount")}</Label>
          <Input
            id="c-amount"
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            value={anyAdvance ? typeable(chosenTotal) : amount}
            readOnly={anyAdvance}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={error === "amount" || error === "tooMuch"}
            className="text-right text-base font-semibold tabular-nums"
          />
          {anyAdvance && (
            <p className="text-xs text-sky-800 dark:text-sky-300" id="advance-note">
              {t("advanceNote")}
            </p>
          )}
          {left && toPaisa(left) > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-400" id="part-note">
              {t("partNote", { left: money(left) })}
            </p>
          )}
          {plan && !plan.ok && plan.error === "tooMuch" && (
            <p className="text-xs text-destructive" id="too-much">
              {t("errors.tooMuch", { due: money(plan.due ?? "0") })}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="c-method">{t("method")}</Label>
          <select id="c-method" name="method" defaultValue={method} onChange={(e) => setMethod(e.target.value)} aria-invalid={error === "method"} className={selectClass}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(`methods.${m}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="c-trx">
            {t("trxId")} {method !== "CASH" && <span className="text-destructive">*</span>}
          </Label>
          <Input id="c-trx" name="trxId" defaultValue={values?.trxId ?? ""} placeholder={method === "CASH" ? t("notForCash") : ""} maxLength={50} autoComplete="off" className="font-mono placeholder:font-sans" aria-invalid={error === "trxId"} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="c-date">{t("paidOn")}</Label>
          <Input id="c-date" type="date" name="paidOn" defaultValue={values?.paidOn ?? today} max={today} aria-invalid={error === "paidOn"} />
        </div>
      </div>

      <Button type="submit" size="lg" disabled={pending || chosen.length === 0 || !plan?.ok} id="collect-submit">
        <HandCoins className="size-4" />
        {pending ? t("taking") : t("take", { amount: typed ? money(typed) : money("0") })}
      </Button>
    </div>
  );
}
