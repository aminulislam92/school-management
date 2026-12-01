"use client";

// The library's rules (T16.2): card kind and validity, fees, limits (per class too), loan days,
// fines, and whether a late book stops a new loan. Uncontrolled fields keyed by the save; the
// typed values come back after a refused save.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LibrarySettingsState } from "@/server/library/settings-actions";
import { CARD_MODES, CARD_VALIDITY } from "@/server/services/library";

const SELECT = "h-9 w-full rounded-md border bg-transparent px-2 text-sm";

export function LibrarySettingsForm({ action, saved, classes }: { action: (p: LibrarySettingsState, f: FormData) => Promise<LibrarySettingsState>; saved: Record<string, string>; classes: { id: number; name: string }[] }) {
  const t = useTranslations("librarySettings");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? saved;
  const k = state.at ?? 0;
  const [validity, setValidity] = useState(v.validity);
  const field = (name: string, opts: { suffix?: string; money?: boolean } = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`ls-${name}`}>{t(`fields.${name}`)}</Label>
      <div className="flex items-center gap-2">
        <Input key={`${name}-${k}`} id={`ls-${name}`} name={name} defaultValue={v[name] ?? ""} inputMode={opts.money ? "decimal" : "numeric"} className="w-32" aria-invalid={state.error === name} />
        {opts.suffix && <span className="text-sm text-muted-foreground">{t(opts.suffix)}</span>}
      </div>
    </div>
  );
  return (
    <form action={formAction} className="space-y-6" id="library-settings">
      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ls-cardMode">{t("fields.cardMode")}</Label>
          <select key={`m-${k}`} id="ls-cardMode" name="cardMode" defaultValue={v.cardMode} className={SELECT}>
            {CARD_MODES.map((m) => <option key={m} value={m}>{t(`cardModes.${m}`)}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">{t("hints.cardMode")}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ls-validity">{t("fields.validity")}</Label>
          <select key={`v-${k}`} id="ls-validity" name="validity" defaultValue={v.validity} onChange={(e) => setValidity(e.target.value)} className={SELECT}>
            {CARD_VALIDITY.map((m) => <option key={m} value={m}>{t(`validities.${m}`)}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">{validity === "SESSION" ? t("hints.session") : t("hints.months")}</p>
        </div>
        {field("validityMonths", { suffix: "months" })}
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <h2 className="font-medium md:col-span-2">{t("feesTitle")}</h2>
        {field("cardFee", { suffix: "taka", money: true })}
        {field("lostCardFee", { suffix: "taka", money: true })}
        {field("finePerDay", { suffix: "takaPerDay", money: true })}
        {field("staffFinePerDay", { suffix: "takaPerDay", money: true })}
        <p className="text-xs text-muted-foreground md:col-span-2">{t("hints.money")}</p>
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <h2 className="font-medium md:col-span-2">{t("loansTitle")}</h2>
        {field("studentLimit", { suffix: "books" })}
        {field("staffLimit", { suffix: "books" })}
        {field("studentLoanDays", { suffix: "days" })}
        {field("staffLoanDays", { suffix: "days" })}
        <label key={`o-${k}`} className="flex items-start gap-2 text-sm md:col-span-2">
          <input type="checkbox" name="overdueBlocks" defaultChecked={v.overdueBlocks === "on"} className="mt-0.5 size-4" />
          <span>{t("fields.overdueBlocks")}</span>
        </label>
        <label key={`tc-${k}`} className="flex items-start gap-2 text-sm md:col-span-2">
          <input type="checkbox" name="tcBlocks" defaultChecked={v.tcBlocks === "on"} className="mt-0.5 size-4" />
          <span>{t("fields.tcBlocks")}</span>
        </label>
      </section>
      {classes.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-medium">{t("classLimitsTitle")}</h2>
          <p className="text-xs text-muted-foreground">{t("hints.classLimits")}</p>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
            {classes.map((c) => (
              <label key={`${c.id}-${k}`} className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-sm">
                <span>{c.name}</span>
                <Input name={`class:${c.id}`} defaultValue={v[`class:${c.id}`] ?? ""} inputMode="numeric" className="h-8 w-16" aria-label={c.name} />
              </label>
            ))}
          </div>
        </section>
      )}
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.done && <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("saved")}</p>}
      <Button type="submit" disabled={pending} id="library-settings-save"><Save className="size-4" />{t("save")}</Button>
    </form>
  );
}
