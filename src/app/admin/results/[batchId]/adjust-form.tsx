"use client";

// Weighted final result, a student absent in one exam (US-7.4): the admin can leave that exam
// out for that subject, with a reason. The other exams' weights then make up 100% for it.
// It counts from the next "process again".
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Scale, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ReviewState } from "@/server/results/review-actions";

export function AdjustForm({ action, enrollmentId, subjectKey, examId, exam }: { action: (prev: ReviewState, formData: FormData) => Promise<ReviewState>; enrollmentId: number; subjectKey: string; examId: number; exam: string }) {
  const t = useTranslations("resultReview");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2" data-adjust={`${subjectKey}:${examId}`} noValidate>
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <input type="hidden" name="subjectKey" value={subjectKey} />
      <input type="hidden" name="examId" value={examId} />
      <Input key={state.at ?? 0} name="reason" maxLength={200} defaultValue={state.values?.reason ?? ""} placeholder={t("adjustReason")} aria-label={t("adjustReason")} className="h-7 w-56 text-xs" aria-invalid={state.error === "reason"} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        <Scale className="size-3.5" />
        {t("adjust", { exam })}
      </Button>
      {state.error && <span role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</span>}
    </form>
  );
}

export function RemoveAdjustment({ action }: { action: () => Promise<ReviewState> }) {
  const t = useTranslations("resultReview");
  const [state, formAction, pending] = useActionState(async () => action(), {});
  return (
    <form action={formAction} className="inline">
      <Button type="submit" size="sm" variant="ghost" disabled={pending} className="h-6 px-1.5 text-xs">
        <X className="size-3.5" />
        {t("unadjust")}
      </Button>
      {state.error && <span role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</span>}
    </form>
  );
}
