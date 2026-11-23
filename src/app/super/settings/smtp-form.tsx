"use client";

// The platform's mail server (T6.13): host, port, security, login, sender. The password field is
// always empty — a saved one is only said to be there; type a new one to change it. A test email
// goes to the super admin's own address. Uncontrolled fields (defaultValue), keyed by the save.
import { useActionState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Mail, Save, Trash2 } from "lucide-react";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SMTP_NAME_MAX, SMTP_SECURITY, type SmtpSecurity } from "@/server/email/smtp-schema";
import type { SmtpState, SmtpTestState } from "@/server/super/platform-settings-actions";

type Saved = { host: string; port: string; security: SmtpSecurity; user: string; from: string; fromName: string };
type View = Saved & { hasPassword: boolean; passwordUnreadable: boolean; source: "db" | "env" | "off"; envHost: string | null; testedAt: string | null; testOk: boolean | null; myEmail: string | null };

export function SmtpForm({
  view,
  save,
  clear,
  test,
}: {
  view: View;
  save: (prev: SmtpState, formData: FormData) => Promise<SmtpState>;
  clear: () => Promise<{ ok: true }>;
  test: (prev: SmtpTestState) => Promise<SmtpTestState>;
}) {
  const t = useTranslations("superSettings.smtp");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(save, {});
  const [tested, testAction, testing] = useActionState(test, {});
  const [clearing, startClear] = useTransition();
  const v = state.values ?? view;
  const k = state.at ?? 0;

  return (
    <div className="space-y-4">
      <p id="smtp-source" className="rounded-md border bg-muted/40 p-3 text-sm" data-source={view.source}>
        {t(`source.${view.source}`, { host: view.envHost ?? "" })}
        {view.testedAt && (
          <span className={view.testOk ? "block text-emerald-700 dark:text-emerald-400" : "block text-destructive"}>
            {t(view.testOk ? "lastTestOk" : "lastTestFailed", { at: format.dateTime(new Date(view.testedAt), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) })}
          </span>
        )}
      </p>
      {view.passwordUnreadable && <p role="alert" className="text-sm text-destructive">{t("unreadable")}</p>}

      <form action={formAction} className="space-y-3" id="smtp-form" noValidate autoComplete="off">
        <div className="grid gap-3 sm:grid-cols-[1fr_7rem_10rem]">
          <div className="space-y-1.5">
            <Label htmlFor="smtp-host">{t("host")}</Label>
            <Input key={`host-${k}`} id="smtp-host" name="host" defaultValue={v.host} placeholder="smtp-relay.brevo.com" aria-invalid={state.error === "host"} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="smtp-port">{t("port")}</Label>
            <Input key={`port-${k}`} id="smtp-port" name="port" inputMode="numeric" defaultValue={v.port} aria-invalid={state.error === "port"} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="smtp-security">{t("security")}</Label>
            <select key={`sec-${k}`} id="smtp-security" name="security" defaultValue={v.security} className="h-9 w-full rounded-md border bg-transparent px-2 text-sm">
              {SMTP_SECURITY.map((s) => (
                <option key={s} value={s}>{t(`securities.${s}`)}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="smtp-user">{t("user")}</Label>
            <Input key={`user-${k}`} id="smtp-user" name="user" defaultValue={v.user} autoComplete="off" aria-invalid={state.error === "user"} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="smtp-password">{t("password")}</Label>
            <PasswordInput key={`pass-${k}`} id="smtp-password" name="password" autoComplete="new-password" placeholder={view.hasPassword ? t("passwordSaved") : t("passwordNone")} aria-invalid={state.error === "password"} />
            <p className="text-xs text-muted-foreground">{t(view.hasPassword ? "passwordKeep" : "passwordHint")}</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="smtp-from">{t("from")}</Label>
            <Input key={`from-${k}`} id="smtp-from" name="from" type="email" defaultValue={v.from} placeholder="no-reply@example.com" aria-invalid={state.error === "from"} />
            <p className="text-xs text-muted-foreground">{t("fromHint")}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="smtp-from-name">{t("fromName")}</Label>
            <Input key={`name-${k}`} id="smtp-from-name" name="fromName" defaultValue={v.fromName} maxLength={SMTP_NAME_MAX} aria-invalid={state.error === "fromName"} />
            <p className="text-xs text-muted-foreground">{t("fromNameHint")}</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("help")}</p>
        {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={pending}>
            <Save className="size-3.5" />
            {t("save")}
          </Button>
          {state.done && (
            <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-4" />
              {t("saved")}
            </span>
          )}
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-3 border-t pt-3">
        <form action={testAction}>
          <Button type="submit" size="sm" variant="outline" disabled={testing || view.source === "off" || !view.myEmail} id="smtp-test">
            <Mail className="size-3.5" />
            {testing ? t("testing") : t("test", { to: view.myEmail ?? "—" })}
          </Button>
        </form>
        {view.source === "db" && (
          <Button type="button" size="sm" variant="ghost" disabled={clearing} id="smtp-clear" onClick={() => startClear(async () => void (await clear()))}>
            <Trash2 className="size-3.5" />
            {t("clear")}
          </Button>
        )}
      </div>
      {tested.ok && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("testSent", { to: tested.to ?? "" })}</p>}
      {tested.error && <p role="alert" className="text-sm text-destructive">{t(`testErrors.${tested.error}`)}</p>}
      {!view.myEmail && <p className="text-xs text-muted-foreground">{t("noEmail")}</p>}
    </div>
  );
}
