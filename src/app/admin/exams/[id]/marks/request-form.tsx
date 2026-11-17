"use client";

// A teacher whose sheet has closed (marks deadline passed) asks the admin for an extension: for
// this sheet or all their sheets of the exam, with a reason (US-7.2). The admin decides on the
// exam page; the answer shows on this page.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MarksTimeState } from "@/server/exams/marks-actions";
import { REQUEST_REASON_MAX } from "@/server/exams/marks-window";

export function RequestForm({ action }: { action: (prev: MarksTimeState, formData: FormData) => Promise<MarksTimeState> }) {
  const t = useTranslations("marksTime");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.errors ? state.values : undefined;
  if (state.done) {
    return (
      <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400" id="request-sent">
        <CheckCircle2 className="size-4" />
        {t("requestSent")}
      </p>
    );
  }
  return (
    <form action={formAction} className="space-y-2 rounded-md border p-3" id="request-form" noValidate>
      <p className="text-sm font-medium">{t("requestTitle")}</p>
      <div key={state.at ?? 0} className="space-y-2">
        <Input name="reason" maxLength={REQUEST_REASON_MAX} defaultValue={v?.reason ?? ""} placeholder={t("requestReason")} aria-label={t("requestReason")} aria-invalid={!!state.errors?.reason} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="all" defaultChecked={v?.all === "on"} className="size-4 accent-primary" />
          {t("requestAll")}
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          <Send className="size-3.5" />
          {t("requestSend")}
        </Button>
        {state.errors?.reason && <span role="alert" className="text-xs text-destructive">{t("errors.reason")}</span>}
        {state.errors?.form && <span role="alert" className="text-xs text-destructive">{t(`errors.${state.errors.form}`)}</span>}
      </div>
    </form>
  );
}
