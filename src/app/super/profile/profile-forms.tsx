"use client";

// The super admin's profile forms (T6.14). Uncontrolled fields keyed by the save (`state.at`).
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, LogOut, Save } from "lucide-react";
import { CodeCountdown } from "@/components/code-countdown";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EmailChangeState, ProfileState } from "@/server/super/profile-actions";
import { DISPLAY_NAME_MAX } from "@/server/super/profile-schema";

export function ProfileForm({ action, saved }: { action: (p: ProfileState, f: FormData) => Promise<ProfileState>; saved: { displayName: string; phone: string } }) {
  const t = useTranslations("superProfile.about");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? saved;
  return (
    <form action={formAction} className="space-y-3" id="super-profile-form" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="displayName">{t("name")}</Label>
          <Input key={`n-${state.at ?? 0}`} id="displayName" name="displayName" defaultValue={v.displayName} maxLength={DISPLAY_NAME_MAX} aria-invalid={state.error === "displayName"} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="phone">{t("phone")}</Label>
          <Input key={`p-${state.at ?? 0}`} id="phone" name="phone" type="tel" inputMode="tel" defaultValue={v.phone} placeholder="01XXXXXXXXX" aria-invalid={state.error === "phone"} />
        </div>
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      <div className="flex items-center gap-3">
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
  );
}

export function EmailChangeForm({ action }: { action: (p: EmailChangeState, f: FormData) => Promise<EmailChangeState> }) {
  const t = useTranslations("superProfile.email");
  const [state, formAction, pending] = useActionState(action, { step: "request" });
  const error = state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>;

  if (state.step === "done") {
    return <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="email-changed">{t("done", { email: state.email ?? "" })}</p>;
  }
  if (state.step === "code") {
    return (
      <form action={formAction} className="space-y-3" id="email-code-form" noValidate>
        <input type="hidden" name="step" value="confirm" />
        <p className="text-sm text-muted-foreground">{t("sent", { email: state.newEmail ?? "", minutes: state.code?.minutes ?? 0 })}</p>
        {state.code && <CodeCountdown key={state.code.at} seconds={state.code.expiresIn} id="email-countdown" />}
        <div className="space-y-1.5">
          <Label htmlFor="email-code">{t("code")}</Label>
          <Input id="email-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" className="w-40" required autoFocus />
        </div>
        {error}
        <Button type="submit" size="sm" disabled={pending}>{t("confirm")}</Button>
      </form>
    );
  }
  return (
    <form action={formAction} className="space-y-3" id="email-change-form" noValidate>
      <input type="hidden" name="step" value="request" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="newEmail">{t("newEmail")}</Label>
          <Input key={`e-${state.at ?? 0}`} id="newEmail" name="newEmail" type="email" defaultValue={state.newEmail ?? ""} autoComplete="email" aria-invalid={["email", "same", "taken"].includes(state.error ?? "")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="current-password">{t("password")}</Label>
          <PasswordInput id="current-password" name="password" autoComplete="current-password" aria-invalid={state.error === "password"} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
      {error}
      <Button type="submit" size="sm" disabled={pending}>{t("send")}</Button>
    </form>
  );
}

export function LogoutOthersButton({ action }: { action: () => Promise<{ ok: true }> }) {
  const t = useTranslations("superProfile.security");
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  return (
    <span className="inline-flex items-center gap-3">
      <Button type="button" size="sm" variant="outline" disabled={pending} id="logout-others" onClick={() => start(async () => { await action(); setDone(true); })}>
        <LogOut className="size-3.5" />
        {t("logoutOthers")}
      </Button>
      {done && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("loggedOut")}</span>}
    </span>
  );
}
