"use client";

// Where the school takes the application fee (T6.10): its own SSLCommerz store, its own bKash
// merchant account (Tokenized Checkout), its Sonali Payment Gateway, and a note for parents (e.g.
// paying cash at the office). Secrets (store password, bKash app secret and password, SPG
// password) are never shown again: empty keeps them.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { savePaySettingsAction, type PayState } from "@/server/admission/pay-actions";

type Saved = { sslPass: boolean; bkashSecret: boolean; bkashPassword: boolean; spgPassword: boolean };

export function PaySettingsForm({ initial, saved, callbackBase, devDemo = false }: { initial: Record<string, string>; saved: Saved; callbackBase: string; devDemo?: boolean }) {
  const t = useTranslations("onlineAdmission.paySettings");
  const [state, action, pending] = useActionState<PayState, FormData>(savePaySettingsAction, {});
  const v = state.values ?? initial;
  const err = (k: string) => state.errors?.[k] && <p role="alert" className="text-xs text-destructive" data-error={k}>{t(`errors.${state.errors[k]}`)}</p>;
  const text = (name: string, labelKey: string, opts: { secret?: boolean; kept?: boolean } = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{t(labelKey)}</Label>
      <Input
        id={name} name={name} autoComplete={opts.secret ? "new-password" : "off"} spellCheck={false}
        type={opts.secret ? "password" : "text"} defaultValue={opts.secret ? undefined : v[name]}
        placeholder={opts.secret && opts.kept ? t("passKept") : ""} aria-invalid={!!state.errors?.[name]}
      />
      {err(name)}
    </div>
  );
  /** "On for: [admission fee] [monthly and other fees]" for one way of paying. */
  const uses = (admission: string, fees: string) => (
    <div className="space-y-1.5 rounded-md border p-3" data-uses={admission}>
      <p className="text-sm font-medium">{t("useFor")}</p>
      {box(admission, "useAdmission")}
      {box(fees, "useFees")}
    </div>
  );
  const box = (name: string, labelKey: string) => (
    <Label className="flex items-center gap-2 font-normal">
      <input type="checkbox" name={name} defaultChecked={v[name] === "on"} className="size-4 accent-primary" />{t(labelKey)}
    </Label>
  );

  return (
    <form action={action} className="space-y-8" id="pay-settings">
      <div key={state.at ?? 0} className="space-y-8">
        {err("ways")}
        {err("feeWays")}
        <fieldset className="space-y-3">
          <legend className="text-base font-semibold">{t("gatewayTitle")}</legend>
          <p className="text-sm text-muted-foreground">{t("gatewayHint")}</p>
          {uses("sslEnabled", "feeSslEnabled")}
          <div className="grid gap-3 sm:grid-cols-2">
            {text("sslStoreId", "storeId")}
            {text("sslStorePass", "storePass", { secret: true, kept: saved.sslPass })}
          </div>
          {box("sslSandbox", "sandbox")}
          <div className="rounded-md bg-muted p-3 text-xs">
            <p className="font-medium">{t("ipnTitle")}</p>
            <p className="mt-1 break-all font-mono">{callbackBase}/api/admission/sslcommerz/ipn</p>
            <p className="mt-1 text-muted-foreground">{t("ipnHint")}</p>
          </div>
        </fieldset>

        <fieldset className="space-y-3 border-t pt-6" id="bkash-settings">
          <legend className="text-base font-semibold">{t("bkashTitle")}</legend>
          <p className="text-sm text-muted-foreground">{t("bkashHint")}</p>
          {devDemo && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200" id="bkash-demo-hint">{t("bkashDemoHint")}</p>}
          {uses("bkashEnabled", "feeBkashEnabled")}
          <div className="grid gap-3 sm:grid-cols-2">
            {text("bkashAppKey", "bkashAppKey")}
            {text("bkashAppSecret", "bkashAppSecret", { secret: true, kept: saved.bkashSecret })}
            {text("bkashUsername", "bkashUsername")}
            {text("bkashPassword", "bkashPassword", { secret: true, kept: saved.bkashPassword })}
          </div>
          {box("bkashSandbox", "bkashSandbox")}
          <div className="rounded-md bg-muted p-3 text-xs">
            <p className="font-medium">{t("bkashCallbackTitle")}</p>
            <p className="mt-1 break-all font-mono">{callbackBase}/api/admission/bkash/callback</p>
            <p className="mt-1 text-muted-foreground">{t("bkashCallbackHint")}</p>
          </div>
        </fieldset>

        <fieldset className="space-y-3 border-t pt-6" id="spg-settings">
          <legend className="text-base font-semibold">{t("spgTitle")}</legend>
          <p className="text-sm text-muted-foreground">{t("spgHint")}</p>
          {devDemo && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200" id="spg-demo-hint">{t("spgDemoHint")}</p>}
          {uses("spgEnabled", "feeSpgEnabled")}
          <div className="grid gap-3 sm:grid-cols-2">
            {text("spgUsername", "spgUsername")}
            {text("spgPassword", "spgPassword", { secret: true, kept: saved.spgPassword })}
            {text("spgAccountNo", "spgAccountNo")}
          </div>
          {box("spgSandbox", "spgSandbox")}
          <div className="rounded-md bg-muted p-3 text-xs">
            <p className="font-medium">{t("spgReturnTitle")}</p>
            <p className="mt-1 break-all font-mono">{callbackBase}/api/admission/spg/return</p>
            <p className="mt-1 break-all font-mono">{callbackBase}/api/fees/spg/return</p>
            <p className="mt-1 text-muted-foreground">{t("spgReturnHint")}</p>
          </div>
        </fieldset>

        <fieldset className="space-y-3 border-t pt-6">
          <legend className="text-base font-semibold">{t("cashTitle")}</legend>
          {uses("cashEnabled", "feeCashEnabled")}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="instructions">{t("instructions")}</Label>
              <Textarea id="instructions" name="instructions" rows={3} maxLength={1000} defaultValue={v.instructions} placeholder={t("instructionsPlaceholder")} />
              {err("instructions")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="feeInstructions">{t("feeInstructions")}</Label>
              <Textarea id="feeInstructions" name="feeInstructions" rows={3} maxLength={1000} defaultValue={v.feeInstructions} placeholder={t("feeInstructionsPlaceholder")} />
              {err("feeInstructions")}
            </div>
          </div>
        </fieldset>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} id="pay-settings-save"><Save className="size-4" />{t("save")}</Button>
        {state.done && <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("saved")}</span>}
      </div>
    </form>
  );
}
