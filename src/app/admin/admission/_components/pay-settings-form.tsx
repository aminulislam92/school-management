"use client";

// Where the school takes the application fee (T6.10): its Send Money numbers (bKash, Nagad,
// Rocket) and its own SSLCommerz store. The store password is never shown again: empty keeps it.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { savePaySettingsAction, type PayState } from "@/server/admission/pay-actions";
import { MANUAL_METHODS, WALLET_KINDS } from "@/server/admission/pay-schema";

const select = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function PaySettingsForm({ initial, hasPass, callbackBase }: { initial: Record<string, string>; hasPass: boolean; callbackBase: string }) {
  const t = useTranslations("onlineAdmission.paySettings");
  const tm = useTranslations("apply.pay");
  const [state, action, pending] = useActionState<PayState, FormData>(savePaySettingsAction, {});
  const v = state.values ?? initial;
  const err = (k: string) => state.errors?.[k] && <p role="alert" className="text-xs text-destructive" data-error={k}>{t(`errors.${state.errors[k]}`)}</p>;

  return (
    <form action={action} className="space-y-8" id="pay-settings">
      <div key={state.at ?? 0} className="space-y-8">
        <fieldset className="space-y-3">
          <legend className="text-base font-semibold">{t("walletsTitle")}</legend>
          <p className="text-sm text-muted-foreground">{t("walletsHint")}</p>
          <div className="space-y-3">
            {MANUAL_METHODS.map((m) => {
              const k = m.toLowerCase();
              return (
                <div key={m} className="grid items-start gap-3 sm:grid-cols-[7rem_1fr_11rem]">
                  <Label htmlFor={`${k}Number`} className="pt-2">{tm(`methods.${m}`)}</Label>
                  <div className="space-y-1">
                    <Input id={`${k}Number`} name={`${k}Number`} inputMode="tel" defaultValue={v[`${k}Number`]} placeholder={m === "ROCKET" ? "01XXXXXXXXXX" : "01XXXXXXXXX"} aria-invalid={!!state.errors?.[`${k}Number`]} />
                    {err(`${k}Number`)}
                  </div>
                  <select name={`${k}Kind`} defaultValue={v[`${k}Kind`] || "PERSONAL"} className={select} aria-label={t("kindFor", { method: tm(`methods.${m}`) })}>
                    {WALLET_KINDS.map((w) => <option key={w} value={w}>{tm(`kinds.${w}`)}</option>)}
                  </select>
                </div>
              );
            })}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="instructions">{t("instructions")}</Label>
            <Textarea id="instructions" name="instructions" rows={3} maxLength={1000} defaultValue={v.instructions} placeholder={t("instructionsPlaceholder")} />
            {err("instructions")}
          </div>
        </fieldset>

        <fieldset className="space-y-3 border-t pt-6">
          <legend className="text-base font-semibold">{t("gatewayTitle")}</legend>
          <p className="text-sm text-muted-foreground">{t("gatewayHint")}</p>
          <Label className="flex items-center gap-2 font-normal">
            <input type="checkbox" name="sslEnabled" defaultChecked={v.sslEnabled === "on"} className="size-4 accent-primary" />{t("sslEnabled")}
          </Label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sslStoreId">{t("storeId")}</Label>
              <Input id="sslStoreId" name="sslStoreId" defaultValue={v.sslStoreId} autoComplete="off" spellCheck={false} aria-invalid={!!state.errors?.sslStoreId} />
              {err("sslStoreId")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sslStorePass">{t("storePass")}</Label>
              <Input id="sslStorePass" name="sslStorePass" type="password" autoComplete="new-password" placeholder={hasPass ? t("passKept") : ""} aria-invalid={!!state.errors?.sslStorePass} />
              {err("sslStorePass")}
            </div>
          </div>
          <Label className="flex items-center gap-2 font-normal">
            <input type="checkbox" name="sslSandbox" defaultChecked={v.sslSandbox === "on"} className="size-4 accent-primary" />{t("sandbox")}
          </Label>
          <div className="rounded-md bg-muted p-3 text-xs">
            <p className="font-medium">{t("ipnTitle")}</p>
            <p className="mt-1 break-all font-mono">{callbackBase}/api/admission/sslcommerz/ipn</p>
            <p className="mt-1 text-muted-foreground">{t("ipnHint")}</p>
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
