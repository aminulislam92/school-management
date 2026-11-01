"use client";

// A staff member's login: make one (roles + a temporary password shown once),
// or change the roles of an existing one.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Copy, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LoginFormState } from "@/server/staff/staff-actions";
import { STAFF_ROLES } from "@/server/staff/staff-schema";

type Props = {
  hasLogin: boolean;
  roles: string[];
  canMake: boolean; // staff is active
  createAction: (prev: LoginFormState, formData: FormData) => Promise<LoginFormState>;
  rolesAction: (prev: LoginFormState, formData: FormData) => Promise<LoginFormState>;
};

export function LoginCard({ hasLogin, roles, canMake, createAction, rolesAction }: Props) {
  const t = useTranslations("staffLogin");
  const te = useTranslations("staffErrors");
  const [created, createFormAction, creating] = useActionState(createAction, {});
  const [saved, rolesFormAction, saving] = useActionState(rolesAction, {});
  const [copied, setCopied] = useState(false);

  // Just made: show the password ONCE. It isn't kept anywhere it can be read again.
  if (created.created) {
    const c = created.created;
    return (
      <div id="login-created" className="space-y-3 rounded-md border border-emerald-600/40 bg-emerald-50 p-4 text-sm text-emerald-950 dark:bg-emerald-950 dark:text-emerald-50">
        <p className="flex items-center gap-2 font-medium">
          <CheckCircle2 className="size-4" />
          {t("created")}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt>{t("loginWith")}</dt>
          <dd className="font-mono">{[c.phone, c.email].filter(Boolean).join(" / ")}</dd>
          <dt>{t("tempPassword")}</dt>
          <dd className="flex items-center gap-2">
            <span id="temp-password" className="font-mono text-lg font-semibold tracking-wider">{c.tempPassword}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(c.tempPassword).catch(() => {});
                setCopied(true);
              }}
            >
              <Copy className="size-4" />
              {copied ? t("copied") : t("copy")}
            </Button>
          </dd>
        </dl>
        <p className="text-xs">{t("onceHint")}</p>
      </div>
    );
  }

  const boxes = (checked: string[]) => (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{t("roles")}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {STAFF_ROLES.map((r) => (
          <label key={r} className="flex items-start gap-2 rounded-md border p-2 text-sm has-checked:border-primary has-checked:bg-primary/5">
            <input type="checkbox" name="roles" value={r} defaultChecked={checked.includes(r)} className="mt-0.5 size-4 accent-primary" />
            <span>
              <span className="font-medium">{t(`roleNames.${r}`)}</span>
              <span className="block text-xs text-muted-foreground">{t(`roleHints.${r}`)}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
  const error = (s: LoginFormState) => {
    const code = s.errors && (s.errors.roles ?? s.errors.form);
    return code ? <p id="login-error" role="alert" className="text-sm text-destructive">{te(code)}</p> : null;
  };

  if (!hasLogin) {
    if (!canMake) return <p className="text-sm text-muted-foreground">{t("inactiveNoLogin")}</p>;
    return (
      <form action={createFormAction} className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("noLogin")}</p>
        <div key={created.at ?? 0}>{boxes(["TEACHER"])}</div>
        {error(created)}
        <Button type="submit" disabled={creating}>
          <KeyRound className="size-4" />
          {creating ? t("making") : t("make")}
        </Button>
      </form>
    );
  }

  return (
    <form action={rolesFormAction} className="space-y-3">
      <div key={saved.at ?? 0}>{boxes(roles)}</div>
      {error(saved)}
      {saved.saved && (
        <p id="roles-saved" role="status" className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
          {t("rolesSaved")}
        </p>
      )}
      <Button type="submit" variant="outline" disabled={saving}>
        {saving ? t("saving") : t("saveRoles")}
      </Button>
    </form>
  );
}
