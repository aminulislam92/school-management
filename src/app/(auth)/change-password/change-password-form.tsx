"use client";

// T1.22: a refused change says why at the top, marks the box that is wrong, and keeps what was typed
// (the boxes are controlled: a form action would otherwise empty them). While typing, a short list
// ticks off the rules (length, letters and numbers, the two boxes the same), so most mistakes never
// reach the server. On a first login the first box is the temporary password just used.
import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check, CircleAlert, Circle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/ui/label";
import { changePasswordAction, type ChangePasswordState } from "@/server/auth/actions";
import { MIN_PASSWORD_LENGTH } from "@/server/auth/password-policy";

/** Which box a refusal is about. */
const BOX: Record<string, "current" | "next" | "confirm"> = { wrongCurrent: "current", mismatch: "confirm", sameAsOld: "next", tooShort: "next", tooLong: "next", needsLetterAndNumber: "next", tooCommon: "next" };

export function ChangePasswordForm({ cancelHref, firstLogin = false }: { cancelHref: string | null; firstLogin?: boolean }) {
  const t = useTranslations("changePassword");
  const [state, formAction, pending] = useActionState<ChangePasswordState, FormData>(changePasswordAction, {});
  const [v, setV] = useState({ current: "", next: "", confirm: "" });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((o) => ({ ...o, [k]: e.target.value }));
  const wrong = state.error ? BOX[state.error] : undefined;

  const rules = [
    { key: "ruleLength", ok: v.next.length >= MIN_PASSWORD_LENGTH },
    { key: "ruleMix", ok: /\p{L}/u.test(v.next) && /\p{N}/u.test(v.next) },
    { key: "ruleSame", ok: v.confirm.length > 0 && v.next === v.confirm },
  ] as const;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.error && (
        <p id="change-password-error" role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm font-medium text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          {t(`errors.${state.error}`, { min: MIN_PASSWORD_LENGTH })}
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="current">{firstLogin ? t("currentTemp") : t("current")}</Label>
        <PasswordInput id="current" name="current" autoComplete="current-password" required value={v.current} onChange={set("current")} aria-invalid={wrong === "current"} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="next">{t("next")}</Label>
        <PasswordInput id="next" name="next" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} aria-describedby="password-rules" required value={v.next} onChange={set("next")} aria-invalid={wrong === "next"} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm">{t("confirm")}</Label>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required value={v.confirm} onChange={set("confirm")} aria-invalid={wrong === "confirm"} aria-describedby="password-rules" />
      </div>
      <ul id="password-rules" className="space-y-1 text-xs" aria-live="polite">
        {rules.map((r) => (
          <li key={r.key} data-ok={r.ok || undefined} className={`flex items-center gap-1.5 ${r.ok ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>
            {r.ok ? <Check className="size-3.5" aria-hidden /> : <Circle className="size-3.5" aria-hidden />}
            {t(r.key, { min: MIN_PASSWORD_LENGTH })}
            <span className="sr-only">{r.ok ? t("ruleOk") : t("ruleNotYet")}</span>
          </li>
        ))}
      </ul>

      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={pending}>
          {pending ? t("saving") : t("save")}
        </Button>
        {cancelHref && (
          <Link href={cancelHref} className={buttonVariants({ variant: "outline" })}>
            {t("cancel")}
          </Link>
        )}
      </div>
    </form>
  );
}
