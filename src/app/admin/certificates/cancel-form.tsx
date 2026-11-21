"use client";

// Cancel one certificate (T13.8): opens under the row, asks the reason (at least 3 letters),
// then the list shows it cancelled. useActionState; the reason comes back after a failed try.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CertificateFormState } from "@/server/certificates/certificate-actions";

export function CancelForm({ number, action }: { number: string; action: (prev: CertificateFormState, formData: FormData) => Promise<CertificateFormState> }) {
  const t = useTranslations("certificateRegister");
  const [state, formAction, pending] = useActionState(action, {});
  const error = state.errors?.reason ?? state.errors?.form;
  return (
    <details className="text-xs" open={!!error}>
      <summary className="cursor-pointer text-destructive hover:underline">{t("cancel")}</summary>
      <form action={formAction} className="mt-2 flex flex-wrap items-center gap-2" noValidate>
        <Input key={state.at ?? 0} name="reason" maxLength={300} required defaultValue={state.values?.reason ?? ""} placeholder={t("reasonHint")} aria-label={t("reasonFor", { number })} className="h-7 w-56 text-xs" />
        <Button type="submit" size="sm" variant="destructive" className="h-7" disabled={pending}>{pending ? t("cancelling") : t("cancelConfirm")}</Button>
        {error && <p role="alert" className="w-full text-destructive">{t(`errors.${error}`)}</p>}
      </form>
    </details>
  );
}
