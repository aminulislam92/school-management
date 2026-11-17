"use client";

// A teacher's remark on one student's result (US-7.3): written by the admin or the section's
// class teacher while the result isn't published; empty = no remark. Shown on the marksheet and
// in the portal.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { REMARK_MAX } from "@/server/results/remark";
import type { ReviewState } from "@/server/results/review-actions";

export function RemarkForm({ action, initial }: { action: (prev: ReviewState, formData: FormData) => Promise<ReviewState>; initial: string }) {
  const t = useTranslations("resultReview");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-1.5 rounded-md border p-2" data-remark-form noValidate>
      <label className="flex items-center gap-1 text-xs font-medium">
        <MessageSquareText className="size-3.5" />
        {t("remark")}
      </label>
      <Textarea key={state.at ?? 0} name="text" rows={2} maxLength={REMARK_MAX} defaultValue={state.values?.text ?? initial} placeholder={t("remarkPlaceholder")} aria-label={t("remark")} className="text-sm" />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          {t("saveRemark")}
        </Button>
        {state.done && (
          <span role="status" className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-3.5" />
            {t("remarkSaved")}
          </span>
        )}
        {state.error && <span role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</span>}
      </div>
    </form>
  );
}
