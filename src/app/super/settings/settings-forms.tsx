"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PdfCreditState } from "@/server/super/platform-settings-actions";

type Action = (prev: PdfCreditState, formData: FormData) => Promise<PdfCreditState>;

/** The PDF credit line, with a preview of how it sits at the bottom of a page. */
export function PdfCreditForm({ action, saved }: { action: Action; saved: string }) {
  const t = useTranslations("superSettings.pdfCredit");
  const [state, formAction, pending] = useActionState(action, {});
  const start = state.value ?? saved;
  const [text, setText] = useState(start);
  return (
    <form action={formAction} className="space-y-3" id="pdf-credit-form">
      <div className="space-y-1.5">
        <Label htmlFor="pdfCredit">{t("label")}</Label>
        <Input key={state.at ?? 0} id="pdfCredit" name="pdfCredit" defaultValue={start} maxLength={120} placeholder={t("placeholder")} onChange={(e) => setText(e.target.value)} aria-invalid={!!state.error} />
        <p className="text-xs text-muted-foreground">{t("empty")}</p>
        {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
      </div>
      <div className="rounded-md border bg-muted/40 p-3" aria-hidden>
        <div className="mx-auto flex h-24 max-w-xs flex-col justify-end rounded-sm border bg-white px-2 pb-1 shadow-sm">
          <div className="mb-auto mt-2 space-y-1">
            <div className="h-1.5 w-2/3 rounded bg-neutral-200" />
            <div className="h-1.5 w-1/2 rounded bg-neutral-200" />
          </div>
          <p className="truncate text-right text-[9px] text-neutral-500" id="pdf-credit-preview">{text.trim() || t("none")}</p>
        </div>
      </div>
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
