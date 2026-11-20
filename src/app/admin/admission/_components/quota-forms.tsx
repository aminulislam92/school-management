"use client";

// Quotas (T10.5): the circular's settings, and the office's check of one application's claim.
// Uncontrolled fields (React resets the form after an action: `values` and key={state.at}).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { QuotaState } from "@/server/admission/quota-actions";
import { QUOTA_KINDS, type QuotaKind, type QuotaRules } from "@/server/admission/quota-schema";

type Action = (prev: QuotaState, f: FormData) => Promise<QuotaState>;
const select = "h-8 rounded-lg border border-input bg-transparent px-2 text-sm";

export function QuotaRulesForm({ action, rules, locked }: { action: Action; rules: QuotaRules; locked: boolean }) {
  const t = useTranslations("admissionQuota");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values;
  const rule = (k: QuotaKind) => rules.list.find((r) => r.kind === k);
  return (
    <form action={formAction} className="space-y-3" id="quota-rules-form">
      <ul className="divide-y rounded-md border text-sm" key={state.at ?? 0}>
        {QUOTA_KINDS.map((k) => (
          <li key={k} className="flex flex-wrap items-center gap-3 p-2.5" data-quota-rule={k}>
            <label className="flex min-w-56 items-center gap-2">
              <input type="checkbox" name={`on_${k}`} defaultChecked={v ? v[`on_${k}`] === "on" : !!rule(k)} disabled={locked} className="size-4 accent-primary" />
              {t(`kinds.${k}`)}
            </label>
            <Input name={`value_${k}`} inputMode="numeric" defaultValue={v?.[`value_${k}`] ?? String(rule(k)?.value ?? "")} disabled={locked} className="w-20" aria-label={t("value")} aria-invalid={!!state.errors?.[`value_${k}`]} />
            <select name={`mode_${k}`} defaultValue={v?.[`mode_${k}`] ?? rule(k)?.mode ?? "PERCENT"} disabled={locked} className={select} aria-label={t("mode")}>
              <option value="PERCENT">{t("modes.PERCENT")}</option>
              <option value="SEATS">{t("modes.SEATS")}</option>
            </select>
            {state.errors?.[`value_${k}`] && <span className="text-xs text-destructive">{t("errors.value")}</span>}
          </li>
        ))}
        <li className="p-2.5">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="twins" defaultChecked={v ? v.twins === "on" : rules.twins} disabled={locked} className="size-4 accent-primary" />
            {t("twins")}
          </label>
        </li>
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending || locked}>{pending ? t("saving") : t("save")}</Button>
        <span className="text-xs text-muted-foreground">{locked ? t("locked") : t("hint")}</span>
      </div>
      {state.done && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("saved")}</p>}
      {(state.error || state.errors?.form) && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error ?? state.errors!.form}`)}</p>}
    </form>
  );
}

export function QuotaClaimForm({ action, kinds, twins, quota, twin, refused, locked }: { action: Action; kinds: QuotaKind[]; twins: boolean; quota: string | null; twin: string | null; refused: boolean; locked: boolean }) {
  const t = useTranslations("admissionQuota");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values;
  return (
    <form action={formAction} className="space-y-3 text-sm" id="quota-claim-form">
      <div key={state.at ?? 0} className="flex flex-wrap items-end gap-3">
        {kinds.length > 0 && (
          <label className="space-y-1">
            <span className="block text-xs text-muted-foreground">{t("claim")}</span>
            <select name="quota" defaultValue={v?.quota ?? quota ?? ""} disabled={locked} className={select}>
              <option value="">{t("noQuota")}</option>
              {kinds.map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}
            </select>
          </label>
        )}
        {twins && (
          <label className="space-y-1">
            <span className="block text-xs text-muted-foreground">{t("twinField")}</span>
            <Input name="twin" defaultValue={v?.twin ?? twin ?? ""} disabled={locked} className="w-36 font-mono" />
          </label>
        )}
        {kinds.length > 0 && (
          <label className="flex items-center gap-2 pb-1.5">
            <input type="checkbox" name="refused" defaultChecked={v ? v.refused === "on" : refused} disabled={locked} className="size-4 accent-primary" />
            {t("refuse")}
          </label>
        )}
        <Button type="submit" size="sm" variant="outline" disabled={pending || locked}>{t("saveClaim")}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{locked ? t("claimLocked") : t("claimHint")}</p>
      {state.done && <p role="status" className="text-emerald-700 dark:text-emerald-400">{t("saved")}</p>}
      {state.error && <p role="alert" className="text-destructive">{t(`errors.${state.error}`)}</p>}
    </form>
  );
}
