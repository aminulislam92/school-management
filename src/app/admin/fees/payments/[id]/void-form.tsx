"use client";

// Voiding a receipt (ADMIN, US-6.7). The receipt is not deleted: it is marked VOID with the
// reason, and what it paid goes back onto its invoices. After it works the page itself shows
// the VOID badge and the reason, so this box simply disappears.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CorrectionState } from "@/server/fees/corrections-actions";

export function VoidForm({ action }: { action: (prev: CorrectionState, formData: FormData) => Promise<CorrectionState> }) {
  const t = useTranslations("receiptVoid");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <details className="rounded-md border border-destructive/40 p-4" id="void-box" open={state.error ? true : undefined}>
      <summary className="cursor-pointer text-sm font-medium text-destructive">{t("open")}</summary>
      <form action={formAction} className="mt-3 space-y-3" id="void-form" noValidate>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
        <div key={state.at ?? 0} className="space-y-2">
          <Label htmlFor="v-reason">{t("reason")}</Label>
          <Textarea id="v-reason" name="reason" rows={2} maxLength={200} defaultValue={state.values?.reason ?? ""} aria-invalid={state.error === "reason"} />
        </div>
        {state.error && (
          <p role="alert" className="text-sm text-destructive" id="void-error">
            {t(`errors.${state.error}`)}
          </p>
        )}
        <Button type="submit" variant="destructive" disabled={pending} id="void-submit">
          <Ban className="size-4" />
          {pending ? t("voiding") : t("confirm")}
        </Button>
      </form>
    </details>
  );
}
