"use client";

// Forms of /super/sms/devices: a phone (name + the deviceId the gateway app shows), a SIM in
// one slot, and the alert number. Uncontrolled fields; a failed save gives the values back.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, RefreshCw, Save, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SmsFormState } from "@/server/super/sms-actions";
import type { GatewayCheckState, RemoveState } from "@/server/super/sms-device-actions";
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

// ── Checking the phones, running the queue, a test through one SIM ─────

type CheckAction = () => Promise<GatewayCheckState>;

/** "Check the phones" (ask the service) and "Send queued SMS now" (the every-minute job, by hand). */
export function GatewayCheck({ check, runNow, knownIds }: { check: CheckAction; runNow: CheckAction; knownIds: string[] }) {
  const t = useTranslations("smsDevices.check");
  const format = useFormatter();
  const [c, checkAction, checking] = useActionState<GatewayCheckState>(() => check(), {});
  const [r, runAction, running] = useActionState<GatewayCheckState>(() => runNow(), {});
  const missing = knownIds.filter((id) => c.phones && !c.phones.some((p) => p.id === id));
  return (
    <div className="space-y-4" id="gateway-check">
      <div className="flex flex-wrap gap-2">
        <form action={checkAction}>
          <Button type="submit" variant="outline" disabled={checking} id="check-phones"><RefreshCw className="size-4" />{checking ? t("checking") : t("check")}</Button>
        </form>
        <form action={runAction}>
          <Button type="submit" variant="outline" disabled={running} id="run-queue"><Send className="size-4" />{running ? t("running") : t("runNow")}</Button>
        </form>
      </div>
      {c.error && (
        <p role="alert" className="text-sm text-destructive" id="check-error">
          {t(`errors.${c.error}`)}
          {c.detail && <span className="block font-mono text-xs">{c.detail}</span>}
        </p>
      )}
      {c.phones && (
        <div className="space-y-1 text-sm" id="check-result">
          <p className="font-medium">{c.phones.length ? t("phonesFound", { n: c.phones.length }) : t("noPhones")}</p>
          <ul className="space-y-1">
            {c.phones.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5" data-phone={p.id}>
                <span className="font-mono">{p.id}</span>
                <span>{p.name}</span>
                <span className="text-muted-foreground">{p.lastSeen ? t("seen", { when: format.relativeTime(new Date(p.lastSeen), new Date()) }) : t("neverSeen")}</span>
                {p.known ? <span className="text-emerald-700 dark:text-emerald-400">{t("known")}</span> : <span className="text-amber-700 dark:text-amber-400">{t("unknown")}</span>}
              </li>
            ))}
          </ul>
          {missing.map((id) => <p key={id} className="text-destructive" data-missing={id}>{t("missing", { id })}</p>)}
        </div>
      )}
      {r.report && (
        <p role="status" className="text-sm" id="run-result">
          {t("ran", { sent: r.report.sent ?? 0, toPhones: r.report.toPhones ?? 0, waiting: r.report.waiting ?? 0, retry: r.report.retry ?? 0, failed: r.report.failed ?? 0, changed: r.report.statusChanged ?? 0 })}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
    </div>
  );
}

/** A test SMS through this SIM only. */
export function SimTest({ action, id }: { action: (prev: GatewayCheckState, f: FormData) => Promise<GatewayCheckState>; id: string }) {
  const t = useTranslations("smsDevices.check");
  const [s, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2" id={id}>
      <div className="space-y-1">
        <Label htmlFor={`${id}-to`} className="text-xs">{t("testTo")}</Label>
        <Input key={s.at ?? 0} id={`${id}-to`} name="to" inputMode="tel" placeholder="01XXXXXXXXX" className="h-8 w-40" />
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}><Send className="size-3.5" />{pending ? t("sending") : t("testSend")}</Button>
      {s.sent !== undefined && <span role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{t("handed", { id: s.sent })}</span>}
      {s.error && (
        <span role="alert" className="text-xs text-destructive">
          {t(`errors.${s.error}`)}
          {s.detail && <span className="block font-mono">{s.detail}</span>}
        </span>
      )}
    </form>
  );
}

/** "Remove" with a second click to be sure. A phone/SIM with SMS history is refused (switch it off). */
export function RemoveButton({ action, what, id }: { action: () => Promise<RemoveState>; what: "phone" | "sim"; id: string }) {
  const t = useTranslations("smsDevices.remove");
  const [sure, setSure] = useState(false);
  const [s, formAction, pending] = useActionState<RemoveState>(() => action(), {});
  return (
    <form action={formAction} className="inline-flex flex-wrap items-center gap-1" id={id}>
      {sure ? (
        <>
          <span className="text-xs text-destructive">{t(`${what}Sure`)}</span>
          <Button type="submit" size="sm" variant="destructive" disabled={pending}><Trash2 className="size-3.5" />{t("yes")}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setSure(false)}>{t("cancel")}</Button>
        </>
      ) : (
        <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => setSure(true)}><Trash2 className="size-3.5" />{t("button")}</Button>
      )}
      {s.error && <span role="alert" className="basis-full text-xs text-destructive">{t(`errors.${s.error}`)}</span>}
    </form>
  );
}
