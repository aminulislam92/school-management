"use client";

// The super admin's forms on a school's users page (T6.15): the password again (10 minutes),
// a new admin (temporary password shown once), and a login's email/phone. Uncontrolled fields.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Copy, ShieldCheck, UserPlus } from "lucide-react";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AddAdminState, LoginEditState, ReauthState } from "@/server/super/school-users-actions";

export function ReauthBox({ action, until }: { action: (p: ReauthState, f: FormData) => Promise<ReauthState>; until: string | null }) {
  const t = useTranslations("superUsers.reauth");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  if (until) {
    return (
      <p id="reauth-ok" className="inline-flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
        <ShieldCheck className="size-4" />
        {t("open", { until: format.dateTime(new Date(until), { timeStyle: "short", timeZone: "Asia/Dhaka" }) })}
      </p>
    );
  }
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2 rounded-md border bg-muted/40 p-3" id="reauth-form">
      <div className="space-y-1">
        <Label htmlFor="reauth-password">{t("label")}</Label>
        <PasswordInput key={state.at ?? 0} id="reauth-password" name="password" autoComplete="current-password" className="w-56" aria-invalid={!!state.error} />
      </div>
      <Button type="submit" size="sm" disabled={pending}>{t("submit")}</Button>
      <p className="basis-full text-xs text-muted-foreground">{t("hint")}</p>
      {state.error && <p role="alert" className="basis-full text-sm text-destructive">{t("wrong")}</p>}
    </form>
  );
}

const errorText = (te: ReturnType<typeof useTranslations>, e: string) => te(e.split(":")[0]);

export function AddAdminForm({ action, schoolId }: { action: (p: AddAdminState, f: FormData) => Promise<AddAdminState>; schoolId: number }) {
  const t = useTranslations("superUsers.addAdmin");
  const te = useTranslations("userErrors");
  const [state, formAction, pending] = useActionState(action, {});
  const [copied, setCopied] = useState(false);
  const v = state.values ?? { name: "", email: "", phone: "" };
  const k = state.at ?? 0;
  return (
    <form action={formAction} className="space-y-3" id="add-admin-form" noValidate>
      <input type="hidden" name="schoolId" value={schoolId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="aa-name">{t("name")}</Label>
          <Input key={`n-${k}`} id="aa-name" name="name" defaultValue={v.name} maxLength={80} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="aa-email">{t("email")}</Label>
          <Input key={`e-${k}`} id="aa-email" name="email" type="email" defaultValue={v.email} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="aa-phone">{t("phone")}</Label>
          <Input key={`p-${k}`} id="aa-phone" name="phone" type="tel" defaultValue={v.phone} placeholder="01XXXXXXXXX" />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
      {state.error && <p role="alert" className="text-sm text-destructive">{errorText(te, state.error)}</p>}
      {state.tempPassword && (
        <p role="status" className="inline-flex flex-wrap items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-950 dark:bg-emerald-950 dark:text-emerald-50" id="new-admin-password">
          {t("created")}
          <span className="font-mono font-semibold tracking-wider">{state.tempPassword}</span>
          <Button type="button" size="sm" variant="ghost" className="h-6 px-1.5" onClick={async () => { await navigator.clipboard.writeText(state.tempPassword!).catch(() => {}); setCopied(true); }}>
            <Copy className="size-3.5" />
            {copied ? t("copied") : t("copy")}
          </Button>
        </p>
      )}
      <Button type="submit" size="sm" disabled={pending}>
        <UserPlus className="size-3.5" />
        {t("submit")}
      </Button>
    </form>
  );
}

export function EditLoginForm({ action, schoolId, userId, saved }: { action: (p: LoginEditState, f: FormData) => Promise<LoginEditState>; schoolId: number; userId: number; saved: { email: string; phone: string } }) {
  const t = useTranslations("superUsers.editLogin");
  const te = useTranslations("userErrors");
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, {});
  if (!open) {
    return <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(true)}>{t("open")}</Button>;
  }
  const v = state.values ?? saved;
  return (
    <form action={formAction} className="flex flex-wrap items-center justify-end gap-1" data-edit-login={userId}>
      <input type="hidden" name="schoolId" value={schoolId} />
      <input type="hidden" name="userId" value={userId} />
      <Input key={`e-${state.at ?? 0}`} name="email" type="email" defaultValue={v.email} placeholder={t("email")} aria-label={t("email")} className="h-8 w-48" />
      <Input key={`p-${state.at ?? 0}`} name="phone" type="tel" defaultValue={v.phone} placeholder={t("phone")} aria-label={t("phone")} className="h-8 w-36" />
      <Button type="submit" size="sm" disabled={pending}>{t("save")}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>{t("cancel")}</Button>
      {state.done && <span role="status" className="basis-full text-right text-xs text-emerald-700">{t("saved")}</span>}
      {state.error && <span role="alert" className="basis-full text-right text-xs text-destructive">{errorText(te, state.error)}</span>}
    </form>
  );
}
