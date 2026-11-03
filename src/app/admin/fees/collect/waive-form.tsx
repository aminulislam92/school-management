"use client";

// Waiving a late fee (ADMIN, US-6.5): pick the month, leave the amount empty for all of it
// (or type less), give the reason. Stays on the page even when nothing is left to waive, so
// "waived" stays visible after the page refreshes.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, HeartHandshake } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CorrectionState } from "@/server/fees/corrections-actions";

export type WaivableInvoice = { id: number; title: string; late: string; max: string };

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function WaiveForm({ action, invoices }: { action: (prev: CorrectionState, formData: FormData) => Promise<CorrectionState>; invoices: WaivableInvoice[] }) {
  const t = useTranslations("lateFeeWaive");
  const format = useFormatter();
  const money = (m: string) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`;
  const [state, formAction, pending] = useActionState(action, {});
  const sig = invoices.map((i) => `${i.id}:${i.max}`).join(",");

  return (
    <details className="rounded-md border p-4" id="waive-box" open={state.error || state.waived ? true : undefined}>
      <summary className="cursor-pointer text-sm font-medium">{t("open", { n: invoices.length })}</summary>
      <div className="mt-3 space-y-3">
        {state.waived && (
          <p role="status" id="waived" className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("waived", { title: state.waived.title, amount: money(state.waived.amount) })}
          </p>
        )}
        {invoices.length === 0 ? (
          <p className="text-sm text-muted-foreground" id="nothing-to-waive">
            {t("nothing")}
          </p>
        ) : (
          <form action={formAction} className="space-y-3" id="waive-form" noValidate>
            <p className="text-sm text-muted-foreground">{t("hint")}</p>
            <Fields key={`${state.at ?? 0}|${sig}`} invoices={invoices} values={state.error === "changed" ? undefined : state.values} error={state.error} money={money} />
            {state.error && (
              <p role="alert" className="text-sm text-destructive" id="waive-error">
                {t(`errors.${state.error}`, { max: money(state.max ?? "0") })}
              </p>
            )}
            <Button type="submit" variant="outline" disabled={pending} id="waive-submit">
              <HeartHandshake className="size-4" />
              {pending ? t("waiving") : t("confirm")}
            </Button>
          </form>
        )}
      </div>
    </details>
  );
}

function Fields({ invoices, values, error, money }: { invoices: WaivableInvoice[]; values?: Record<string, string>; error?: string; money: (m: string) => string }) {
  const t = useTranslations("lateFeeWaive");
  const start = invoices.some((i) => String(i.id) === values?.invoiceId) ? values!.invoiceId : String(invoices[0].id);
  const [picked, setPicked] = useState(start);
  const inv = invoices.find((i) => String(i.id) === picked) ?? invoices[0];
  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_8rem_1fr]">
      <div className="space-y-1">
        <Label htmlFor="w-invoice">{t("invoice")}</Label>
        <select id="w-invoice" name="invoiceId" defaultValue={start} onChange={(e) => setPicked(e.target.value)} className={selectClass}>
          {invoices.map((i) => (
            <option key={i.id} value={i.id}>
              {t("option", { title: i.title, late: money(i.late), max: money(i.max) })}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="w-amount">{t("amount")}</Label>
        <Input id="w-amount" name="amount" inputMode="decimal" autoComplete="off" defaultValue={values?.amount ?? ""} placeholder={t("all", { max: money(inv.max) })} aria-invalid={error === "amount" || error === "tooMuch"} className="text-right" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="w-reason">{t("reason")}</Label>
        <Input id="w-reason" name="reason" maxLength={200} defaultValue={values?.reason ?? ""} aria-invalid={error === "reason"} />
      </div>
    </div>
  );
}
