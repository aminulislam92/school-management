"use client";

// Library cards (T16.3): one member's card (give / renew / lost → a new one), and a section, class
// or all staff at once. "Charge the fee" is ticked by default when the school has a fee; the
// money is taken by accounts (a student's bill, a staff member's dues).
import { useActionState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, CreditCard, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { BulkCardState, CardActionState } from "@/server/library/card-actions";

const SELECT = "h-9 w-full rounded-md border bg-transparent px-2 text-sm";

export function MemberCardForm({ action, holder, can, fees }: {
  action: (p: CardActionState, f: FormData) => Promise<CardActionState>;
  holder: { studentId: number } | { staffId: number };
  can: { issue: boolean; renew: boolean; lost: boolean };
  fees: { card: string; lost: string }; // "20.00"
}) {
  const t = useTranslations("libraryCards");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const date = (ymd: string) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const hid = "studentId" in holder ? <input type="hidden" name="studentId" value={holder.studentId} /> : <input type="hidden" name="staffId" value={holder.staffId} />;
  const one = (what: "issue" | "renew" | "lost", fee: string, Icon: typeof CreditCard, variant: "default" | "outline") => (
    <form action={formAction} className="flex flex-wrap items-center gap-3 rounded-md border p-3" data-card-action={what}>
      {hid}
      <input type="hidden" name="what" value={what} />
      <Button type="submit" size="sm" variant={variant} disabled={pending}><Icon className="size-4" />{t(`actions.${what}`)}</Button>
      {Number(fee) > 0 ? (
        <label key={state.at ?? 0} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="withFee" defaultChecked className="size-4" />
          {t("withFee", { amount: taka(fee) })}
        </label>
      ) : (
        <span className="text-xs text-muted-foreground">{t("noFee")}</span>
      )}
    </form>
  );
  return (
    <div className="space-y-3" id="member-card-actions">
      {can.issue && one("issue", fees.card, CreditCard, "default")}
      {can.renew && one("renew", fees.card, RefreshCw, "outline")}
      {can.lost && one("lost", fees.lost, TriangleAlert, "outline")}
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.done && (
        <p role="status" id="member-card-done" className="inline-flex flex-wrap items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
          {t(`done.${state.done.what}`, { number: state.done.number, date: date(state.done.expiresOn), old: state.done.old ?? "" })}
          {state.done.fee !== "none" && ` ${t(`fee.${state.done.fee}`)}`}
        </p>
      )}
    </div>
  );
}

export function BulkCardForm({ action, scopes, feeOn }: { action: (p: BulkCardState, f: FormData) => Promise<BulkCardState>; scopes: { value: string; label: string; group: string }[]; feeOn: boolean }) {
  const t = useTranslations("libraryCards");
  const [state, formAction, pending] = useActionState(action, {});
  const k = state.at ?? 0;
  const groups = [...new Set(scopes.map((s) => s.group))];
  return (
    <form action={formAction} className="space-y-4" id="bulk-cards">
      <div className="max-w-md space-y-1.5">
        <label htmlFor="bulk-scope" className="text-sm font-medium">{t("bulk.scope")}</label>
        <select key={`s-${k}`} id="bulk-scope" name="scope" defaultValue={state.values?.scope ?? scopes[0]?.value} className={SELECT}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {scopes.filter((s) => s.group === g).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      {feeOn && (
        <label key={`f-${k}`} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="withFee" defaultChecked={state.values ? state.values.withFee === "on" : true} className="size-4" />
          {t("bulk.withFee")}
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="issue" disabled={pending} id="bulk-issue"><CreditCard className="size-4" />{t("bulk.issue")}</Button>
        <Button type="submit" name="intent" value="renew" variant="outline" disabled={pending} id="bulk-renew"><RefreshCw className="size-4" />{t("bulk.renew")}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("bulk.hint")}</p>
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.issued && <p role="status" id="bulk-done" className="text-sm text-emerald-700 dark:text-emerald-400">{t("bulk.issued", state.issued)}{state.issued.noBill > 0 && ` ${t("bulk.noBill", { n: state.issued.noBill })}`}</p>}
      {state.renewed && <p role="status" id="bulk-done" className="text-sm text-emerald-700 dark:text-emerald-400">{t("bulk.renewed", state.renewed)}</p>}
    </form>
  );
}
