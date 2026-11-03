"use client";

// One fee type's late-fee rule, saved on its own.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LateFeeState } from "@/server/fees/fee-setup-actions";
import { LATE_FEE_TYPES } from "@/server/fees/late-fee-schema";

type Values = { isActive: string; dueDay: string; type: string; amount: string; maxAmount: string };

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function LateFeeRuleForm({ action, id, initial }: { action: (prev: LateFeeState, formData: FormData) => Promise<LateFeeState>; id: number; initial: Values }) {
  const t = useTranslations("lateFees");
  const [state, formAction, pending] = useActionState(action, {});
  const v = (state.errors ? (state.values as Values | undefined) : undefined) ?? initial;
  const err = state.errors ?? {};
  const f = (name: string) => `lf-${id}-${name}`;
  const msg = (name: string) => err[name] && <p className="text-xs text-destructive">{t(`errors.${err[name]}`)}</p>;

  return (
    <form action={formAction} className="space-y-3" data-rule-form={id}>
      <div key={state.at ?? 0} className="space-y-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="isActive" defaultChecked={v.isActive === "on"} className="size-4 accent-primary" />
          {t("on")}
        </label>
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor={f("type")} className="text-xs">{t("type")}</Label>
            <select id={f("type")} name="type" defaultValue={v.type} className={selectClass}>
              {LATE_FEE_TYPES.map((k) => (
                <option key={k} value={k}>
                  {t(`types.${k}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={f("amount")} className="text-xs">{t("amount")}</Label>
            <Input id={f("amount")} name="amount" defaultValue={v.amount} inputMode="decimal" placeholder="10" aria-invalid={!!err.amount} />
            {msg("amount")}
          </div>
          <div className="space-y-1">
            <Label htmlFor={f("maxAmount")} className="text-xs">{t("maxAmount")}</Label>
            <Input id={f("maxAmount")} name="maxAmount" defaultValue={v.maxAmount} inputMode="decimal" placeholder={t("noMax")} aria-invalid={!!err.maxAmount} />
            {msg("maxAmount")}
          </div>
          <div className="space-y-1">
            <Label htmlFor={f("dueDay")} className="text-xs">{t("dueDay")}</Label>
            <Input id={f("dueDay")} name="dueDay" defaultValue={v.dueDay} inputMode="numeric" aria-invalid={!!err.dueDay} />
            {msg("dueDay")}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {t("save")}
        </Button>
        {state.saved && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t(state.saved)}
          </span>
        )}
        {err.form && (
          <span role="alert" className="text-sm text-destructive">
            {t(`errors.${err.form}`)}
          </span>
        )}
      </div>
    </form>
  );
}
