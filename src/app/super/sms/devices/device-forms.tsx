"use client";

// Forms of /super/sms/devices: a phone (name + the deviceId the gateway app shows), a SIM in
// one slot, and the alert number. Uncontrolled fields; a failed save gives the values back.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SmsFormState } from "@/server/super/sms-actions";
import { OPERATORS } from "@/server/super/sms-device-schema";

type Action = (prev: SmsFormState, formData: FormData) => Promise<SmsFormState>;
const select = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function useForm(action: Action) {
  const t = useTranslations("smsDevices");
  const [state, formAction, pending] = useActionState(action, {});
  const err = (f: string) => state.errors?.[f] && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors[f]}`)}</p>;
  const done = state.done && (
    <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="size-4" />
      {t("saved")}
    </span>
  );
  return { t, state, formAction, pending, err, done, v: state.values };
}

export function DeviceForm({ action, saved, id }: { action: Action; saved?: { name: string; externalId: string }; id: string }) {
  const { t, state, formAction, pending, err, done, v } = useForm(action);
  return (
    <form action={formAction} className="space-y-3" id={id}>
      <div key={state.at ?? 0} className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-name`}>{t("name")}</Label>
          <Input id={`${id}-name`} name="name" defaultValue={v?.name ?? saved?.name ?? ""} placeholder={t("namePlaceholder")} aria-invalid={!!state.errors?.name} />
          {err("name")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-externalId`}>{t("externalId")}</Label>
          <Input id={`${id}-externalId`} name="externalId" defaultValue={v?.externalId ?? saved?.externalId ?? ""} className="font-mono text-xs" aria-invalid={!!state.errors?.externalId} />
          <p className="text-xs text-muted-foreground">{t("externalIdHint")}</p>
          {err("externalId")}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          <Save className="size-3.5" />
          {saved ? t("save") : t("addPhone")}
        </Button>
        {done}
        {err("form")}
      </div>
    </form>
  );
}

export function SimForm({ action, slot, saved, id }: { action: Action; slot: 1 | 2; saved?: { phone: string; operator: string; dailyLimit: number; perMinute: number; costPaisa: number }; id: string }) {
  const { t, state, formAction, pending, err, done, v } = useForm(action);
  return (
    <form action={formAction} className="space-y-3" id={id}>
      <input type="hidden" name="slot" value={slot} />
      <div key={state.at ?? 0} className="grid gap-3 sm:grid-cols-5">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={`${id}-phone`}>{t("simPhone")}</Label>
          <Input id={`${id}-phone`} name="phone" inputMode="tel" defaultValue={v?.phone ?? saved?.phone ?? ""} placeholder="01XXXXXXXXX" aria-invalid={!!state.errors?.phone} />
          {err("phone")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-operator`}>{t("operator")}</Label>
          <select id={`${id}-operator`} name="operator" defaultValue={v?.operator ?? saved?.operator ?? ""} className={select}>
            <option value="">{t("fromNumber")}</option>
            {OPERATORS.map((o) => (
              <option key={o} value={o}>{t(`operators.${o}`)}</option>
            ))}
          </select>
          {err("operator")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-dailyLimit`}>{t("dailyLimit")}</Label>
          <Input id={`${id}-dailyLimit`} name="dailyLimit" inputMode="numeric" defaultValue={v?.dailyLimit ?? String(saved?.dailyLimit ?? 190)} aria-invalid={!!state.errors?.dailyLimit} />
          {err("dailyLimit")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-perMinute`}>{t("perMinute")}</Label>
          <Input id={`${id}-perMinute`} name="perMinute" inputMode="numeric" defaultValue={v?.perMinute ?? String(saved?.perMinute ?? 10)} aria-invalid={!!state.errors?.perMinute} />
          {err("perMinute")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-cost`}>{t("cost")}</Label>
          <Input id={`${id}-cost`} name="cost" inputMode="decimal" defaultValue={v?.cost ?? ((saved?.costPaisa ?? 10) / 100).toFixed(2)} aria-invalid={!!state.errors?.cost} />
          {err("cost")}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          <Save className="size-3.5" />
          {saved ? t("save") : t("addSim", { slot })}
        </Button>
        {done}
        {err("form")}
      </div>
    </form>
  );
}

export function AlertPhoneForm({ action, saved }: { action: Action; saved: string | null }) {
  const { t, state, formAction, pending, err, done, v } = useForm(action);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3" id="alert-form">
      <div key={state.at ?? 0} className="space-y-1.5">
        <Label htmlFor="alertPhone">{t("alertPhone")}</Label>
        <Input id="alertPhone" name="alertPhone" inputMode="tel" defaultValue={v?.alertPhone ?? saved ?? ""} placeholder="01XXXXXXXXX" className="w-48" aria-invalid={!!state.errors?.alertPhone} />
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        <Save className="size-3.5" />
        {t("save")}
      </Button>
      {done}
      {err("alertPhone")}
    </form>
  );
}
