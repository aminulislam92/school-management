"use client";

// The three forms of /super/sms: the provider account, routing, and a test SMS.
// Selects and checkboxes are uncontrolled (defaultValue/defaultChecked): React resets a
// form after an action; on a failed save the submitted values come back as defaults.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Copy, Save, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { SmsFormState } from "@/server/super/sms-actions";
import { DRIVERS, PROVIDER_CHOICES } from "@/server/super/sms-schema";
import { smsParts } from "@/server/sms/parts";

type Action = (prev: SmsFormState, formData: FormData) => Promise<SmsFormState>;
const select = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function Done({ show, text }: { show?: boolean; text: string }) {
  return show ? (
    <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="size-4" />
      {text}
    </span>
  ) : null;
}

export function ProviderForm({ action, saved }: { action: Action; saved: { providerKey: string; apiUrl: string | null; keyLast4: string | null; senderId: string | null; isMasking: boolean; successText: string | null; cost: string } | null }) {
  const t = useTranslations("superSms");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values;
  const [key, setKey] = useState(v?.providerKey ?? saved?.providerKey ?? "generic-http");
  const err = (f: string) => state.errors?.[f] && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors[f]}`)}</p>;
  return (
    <form action={formAction} className="space-y-4" id="provider-form">
      <div key={state.at ?? 0} className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="providerKey">{t("provider")}</Label>
          <select id="providerKey" name="providerKey" defaultValue={key} onChange={(e) => setKey(e.target.value)} className={select}>
            {PROVIDER_CHOICES.map((p) => (
              <option key={p} value={p}>{t(`providers.${p}`)}</option>
            ))}
          </select>
          {err("providerKey")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cost">{t("cost")}</Label>
          <Input id="cost" name="cost" inputMode="decimal" defaultValue={v?.cost ?? saved?.cost ?? "0.25"} className="w-32" aria-invalid={!!state.errors?.cost} />
          <p className="text-xs text-muted-foreground">{t("costHint")}</p>
          {err("cost")}
        </div>
        {key === "generic-http" && (
          <>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="apiUrl">{t("apiUrl")}</Label>
              <Textarea id="apiUrl" name="apiUrl" rows={2} defaultValue={v?.apiUrl ?? saved?.apiUrl ?? ""} placeholder="https://…/send?api_key={api_key}&senderid={sender_id}&number={to}&message={message}" className="font-mono text-xs" aria-invalid={!!state.errors?.apiUrl} />
              <p className="text-xs text-muted-foreground">{t("apiUrlHint")}</p>
              {err("apiUrl")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="apiKey">{t("apiKey")}</Label>
              <Input id="apiKey" name="apiKey" type="password" autoComplete="off" placeholder={saved?.keyLast4 ? `••••${saved.keyLast4}` : ""} aria-invalid={!!state.errors?.apiKey} />
              <p className="text-xs text-muted-foreground">{saved?.keyLast4 ? t("apiKeyKeep") : t("apiKeyHint")}</p>
              {err("apiKey")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="senderId">{t("senderId")}</Label>
              <Input id="senderId" name="senderId" defaultValue={v?.senderId ?? saved?.senderId ?? ""} />
              <label className="flex items-center gap-2 pt-1 text-sm">
                <input type="checkbox" name="isMasking" defaultChecked={v ? v.isMasking === "on" : saved?.isMasking} className="size-4 accent-primary" />
                {t("masking")}
              </label>
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="successText">{t("successText")}</Label>
              <Input id="successText" name="successText" defaultValue={v?.successText ?? saved?.successText ?? ""} className="font-mono text-xs" />
              <p className="text-xs text-muted-foreground">{t("successTextHint")}</p>
            </div>
          </>
        )}
        {key === "dev-log" && <p className="text-sm text-muted-foreground md:col-span-2">{t("devLogHint")}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="provider-save">
          <Save className="size-4" />
          {t("save")}
        </Button>
        <Done show={state.done} text={t("saved")} />
      </div>
    </form>
  );
}

export function RoutingForm({ action, routing }: { action: Action; routing: { primary: string; otp: string; fallback: boolean } }) {
  const t = useTranslations("superSms");
  const [state, formAction, pending] = useActionState(action, {});
  // after a save: what was chosen (the form is reset, and remounted by `key`)
  const v = state.values ? { primary: state.values.primary, otp: state.values.otp, fallback: state.values.fallback === "on" } : routing;
  return (
    <form action={formAction} className="space-y-4" id="routing-form">
      <div key={state.at ?? 0} className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="primary">{t("primary")}</Label>
          <select id="primary" name="primary" defaultValue={v.primary} className={select}>
            {DRIVERS.map((d) => (
              <option key={d} value={d}>{t(`drivers.${d}`)}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="otp">{t("otp")}</Label>
          <select id="otp" name="otp" defaultValue={v.otp} className={select}>
            {DRIVERS.map((d) => (
              <option key={d} value={d}>{t(`drivers.${d}`)}</option>
            ))}
          </select>
        </div>
      </div>
      <label key={`fb-${state.at ?? 0}`} className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="fallback" defaultChecked={v.fallback} className="mt-0.5 size-4 accent-primary" id="fallback" />
        <span>{t("fallback")}</span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="routing-save">
          <Save className="size-4" />
          {t("save")}
        </Button>
        <Done show={state.done} text={t("saved")} />
      </div>
    </form>
  );
}

export function TestSmsForm({ action }: { action: Action }) {
  const t = useTranslations("superSms");
  const [state, formAction, pending] = useActionState(action, {});
  const [body, setBody] = useState(state.values?.body ?? t("testDefault"));
  const p = smsParts(body);
  return (
    <form action={formAction} className="space-y-3" id="test-form">
      <div className="grid gap-3 md:grid-cols-[14rem_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor="to">{t("to")}</Label>
          <Input id="to" name="to" inputMode="tel" defaultValue={state.values?.to ?? ""} placeholder="01XXXXXXXXX" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="body">{t("body")}</Label>
          <Textarea id="body" name="body" rows={2} defaultValue={body} onChange={(e) => setBody(e.target.value)} />
          <p className="text-xs text-muted-foreground" id="test-parts">{t("partsLine", { units: p.units, parts: p.parts, encoding: p.encoding === "UCS2" ? t("unicode") : "GSM-7", left: p.left })}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" disabled={pending} id="test-send">
          <Send className="size-4" />
          {pending ? t("sending") : t("send")}
        </Button>
        <Done show={state.done} text={t("sent", { parts: state.parts ?? 1 })} />
        {state.errors?.form && (
          <span role="alert" className="text-sm text-destructive" id="test-error">
            {t(`errors.${state.errors.form}`)}
            {state.detail && <span className="block font-mono text-xs">{state.detail}</span>}
          </span>
        )}
      </div>
    </form>
  );
}

export function GatewayForm({ action, saved, webhookUrl }: { action: Action; saved: { url: string; user: string | null; hasPassword: boolean; hasSigningKey: boolean }; webhookUrl: string | null }) {
  const t = useTranslations("superSms");
  const [state, formAction, pending] = useActionState(action, {});
  const [copied, setCopied] = useState(false);
  const v = state.values;
  const err = (f: string) => state.errors?.[f] && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors[f]}`)}</p>;
  return (
    <div className="space-y-4">
      <form action={formAction} className="space-y-4" id="gateway-form">
        <div key={state.at ?? 0} className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="gatewayUrl">{t("gatewayUrl")}</Label>
            <Input id="gatewayUrl" name="gatewayUrl" defaultValue={v?.gatewayUrl ?? saved.url} className="font-mono text-xs" aria-invalid={!!state.errors?.gatewayUrl} />
            <p className="text-xs text-muted-foreground">{t("gatewayUrlHint")}</p>
            {err("gatewayUrl")}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="gatewayUser">{t("gatewayUser")}</Label>
            <Input id="gatewayUser" name="gatewayUser" autoComplete="off" defaultValue={v?.gatewayUser ?? saved.user ?? ""} aria-invalid={!!state.errors?.gatewayUser} />
            {err("gatewayUser")}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="gatewayPassword">{t("gatewayPassword")}</Label>
            <Input id="gatewayPassword" name="gatewayPassword" type="password" autoComplete="new-password" placeholder={saved.hasPassword ? "••••••••" : ""} aria-invalid={!!state.errors?.gatewayPassword} />
            <p className="text-xs text-muted-foreground">{saved.hasPassword ? t("keepSaved") : t("apiKeyHint")}</p>
            {err("gatewayPassword")}
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="signingKey">{t("signingKey")}</Label>
            <Input id="signingKey" name="signingKey" type="password" autoComplete="off" placeholder={saved.hasSigningKey ? "••••••••" : ""} aria-invalid={!!state.errors?.signingKey} />
            <p className="text-xs text-muted-foreground">{saved.hasSigningKey ? t("keepSaved") : t("signingKeyHint")}</p>
            {err("signingKey")}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending} id="gateway-save">
            <Save className="size-4" />
            {t("save")}
          </Button>
          <Done show={state.done} text={t("saved")} />
        </div>
      </form>
      {webhookUrl && (
        <div className="space-y-1.5 rounded-md border bg-muted/30 p-3" id="webhook-box">
          <p className="text-sm font-medium">{t("webhookTitle")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-background px-2 py-1 text-xs" id="webhook-url">{webhookUrl}</code>
            <Button type="button" size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(webhookUrl).then(() => setCopied(true))}>
              <Copy className="size-3.5" />
              {copied ? t("copied") : t("copy")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("webhookHint")}</p>
        </div>
      )}
    </div>
  );
}

/** The provider's delivery-report address (T5.5), to paste in its panel as the DLR callback URL. */
export function DeliveryUrlBox({ url }: { url: string | null }) {
  const t = useTranslations("superSms");
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-4 space-y-1.5 rounded-md border bg-muted/30 p-3" id="dlr-box">
      <p className="text-sm font-medium">{t("dlrTitle")}</p>
      {url ? (
        <div className="flex flex-wrap items-center gap-2">
          <code className="break-all rounded bg-background px-2 py-1 text-xs" id="dlr-url">{url}</code>
          <Button type="button" size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(url).then(() => setCopied(true))}>
            <Copy className="size-3.5" />
            {copied ? t("copied") : t("copy")}
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{t("dlrSaveFirst")}</p>
      )}
      <p className="text-xs text-muted-foreground">{t("dlrHint")}</p>
    </div>
  );
}
