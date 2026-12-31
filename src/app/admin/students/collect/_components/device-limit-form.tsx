"use client";

// T28.11: how many entries one phone may send a day on this class's form. Raised while a class
// teacher fills the class on their own phone, lowered again after; each child keeps its family's
// own mobile number. With the mobile check on, the code goes to the guardian's phone — a teacher in
// class won't have it, so a warning shows.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ENTRY_PER_DEVICE_DAY, PER_DEVICE_MAX, PER_DEVICE_MIN } from "@/server/students/entry-guard";
import type { DeviceLimitState } from "@/server/students/entry-office-actions";

export function DeviceLimitForm({ formId, value, phoneCheck, action }: { formId: number; value: number; phoneCheck: boolean; action: (prev: DeviceLimitState, f: FormData) => Promise<DeviceLimitState> }) {
  const t = useTranslations("entryOffice.deviceLimit");
  const [state, formAction, pending] = useActionState(action, {});
  const id = `per-device-${formId}`;
  return (
    <form action={formAction} className="space-y-1.5" data-device-limit={value}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Smartphone className="size-4 text-muted-foreground" />
        <label htmlFor={id}>{t("label")}</label>
        <Input key={`${value}:${state.at ?? 0}`} id={id} name="perDeviceDay" type="number" inputMode="numeric" min={PER_DEVICE_MIN} max={PER_DEVICE_MAX}
          defaultValue={state.error ? state.value : value} className="h-8 w-20" aria-invalid={!!state.error} />
        <Button type="submit" size="sm" variant="outline" disabled={pending}>{t("save")}</Button>
        {state.saved && <span role="status" className="text-emerald-700 dark:text-emerald-400">{t("saved")}</span>}
      </div>
      <p className="text-xs text-muted-foreground">{value > ENTRY_PER_DEVICE_DAY ? t("raised", { d: ENTRY_PER_DEVICE_DAY }) : t("hint")}</p>
      {state.error && <p role="alert" className="text-xs text-destructive">{t("error", { min: PER_DEVICE_MIN, max: PER_DEVICE_MAX })}</p>}
      {phoneCheck && value > ENTRY_PER_DEVICE_DAY && (
        <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400" data-device-warning><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{t("phoneCheckWarning")}</p>
      )}
    </form>
  );
}
