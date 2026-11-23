"use client";

// "Reset password" in a user row: asks once, then shows the new temporary password
// right there, once. It can't be shown again later.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resetPasswordAction, type ResetState } from "@/server/users/users-actions";

export function ResetPasswordButton({
  userId,
  action = resetPasswordAction,
  fields = {},
}: {
  userId: number;
  /** The super admin's (T6.15) uses its own action, with the school in `fields`. */
  action?: (prev: ResetState, formData: FormData) => Promise<ResetState>;
  fields?: Record<string, string | number>;
}) {
  const t = useTranslations("usersPage");
  const te = useTranslations("userErrors");
  const [state, formAction, pending] = useActionState<ResetState, FormData>(action, {});
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState(false);

  if (state.tempPassword) {
    return (
      <span data-temp={userId} className="inline-flex flex-wrap items-center gap-2 rounded-md bg-emerald-50 px-2 py-1 text-xs text-emerald-950 dark:bg-emerald-950 dark:text-emerald-50">
        {t("newPassword")}
        <span className="font-mono text-sm font-semibold tracking-wider">{state.tempPassword}</span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 px-1.5"
          onClick={async () => {
            await navigator.clipboard.writeText(state.tempPassword!).catch(() => {});
            setCopied(true);
          }}
        >
          <Copy className="size-3.5" />
          {copied ? t("copied") : t("copy")}
        </Button>
      </span>
    );
  }
  if (!asking) {
    return (
      <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(true)}>
        <KeyRound className="size-4" />
        {t("reset")}
      </Button>
    );
  }
  return (
    <form action={formAction} className="inline-flex flex-wrap items-center gap-1">
      <input type="hidden" name="userId" value={userId} />
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Button type="submit" size="sm" variant="destructive" disabled={pending}>
        {t("resetConfirm")}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(false)}>
        {t("cancel")}
      </Button>
      {state.error && (
        <span role="alert" className="text-xs text-destructive">
          {te(state.error)}
        </span>
      )}
    </form>
  );
}
