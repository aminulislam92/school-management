"use client";

// A student's leave application (T8.6). In the portal: from, to, reason for the chosen child.
// For staff (`office`): the student's ID too, and "approve now" with a note.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { StudentLeaveFormState } from "@/server/attendance/student-leave-actions";
import { NOTE_MAX, REASON_MAX } from "@/server/attendance/student-leave-schema";

export function StudentLeaveForm({
  action,
  office = false,
  minDate,
  maxDate,
}: {
  action: (prev: StudentLeaveFormState, formData: FormData) => Promise<StudentLeaveFormState>;
  office?: boolean;
  minDate?: string;
  maxDate: string;
}) {
  const t = useTranslations("studentLeave");
  const te = useTranslations("leave.errors");
  const tf = useTranslations("academicForm");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.errors ? (state.values ?? {}) : {};
  const err = state.errors ?? {};
  const fieldError = (k: string) => err[k] && <p className="text-sm text-destructive">{te(err[k])}</p>;

  return (
    <form action={formAction} className="space-y-4" noValidate id="student-leave-form">
      <div key={state.at ?? 0} className="space-y-4">
        {office && (
          <div className="space-y-2">
            <Label htmlFor="sl-code">{t("studentCode")}</Label>
            <Input id="sl-code" name="studentCode" defaultValue={v.studentCode ?? ""} placeholder={t("studentCodeHint")} className="font-mono" aria-invalid={!!err.studentCode} />
            {fieldError("studentCode")}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="sl-from">{t("from")}</Label>
            <Input id="sl-from" type="date" name="from" defaultValue={v.from ?? ""} min={minDate} max={maxDate} aria-invalid={!!err.from} />
            {fieldError("from")}
          </div>
          <div className="space-y-2">
            <Label htmlFor="sl-to">{t("to")}</Label>
            <Input id="sl-to" type="date" name="to" defaultValue={v.to ?? ""} min={minDate} max={maxDate} aria-invalid={!!err.to} />
            <p className="text-xs text-muted-foreground">{t("toHint")}</p>
            {fieldError("to")}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="sl-reason">{t("reason")}</Label>
          <Textarea id="sl-reason" name="reason" defaultValue={v.reason ?? ""} maxLength={REASON_MAX} rows={3} placeholder={t("reasonHint")} aria-invalid={!!err.reason} />
          {fieldError("reason")}
        </div>
        {office && (
          <>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="approveNow" defaultChecked={v.approveNow === "on"} className="mt-0.5 size-4" />
              <span>
                {t("approveNow")}
                <span className="block text-xs text-muted-foreground">{t("approveNowHint")}</span>
              </span>
            </label>
            <div className="space-y-2">
              <Label htmlFor="sl-note">{t("note")}</Label>
              <Input id="sl-note" name="note" defaultValue={v.note ?? ""} maxLength={NOTE_MAX} />
            </div>
          </>
        )}
      </div>
      {err.form && (
        <p role="alert" className="text-sm text-destructive">
          {te(err.form)}
        </p>
      )}
      {state.done && (
        <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
          {state.done.approved ? t("savedApproved", { days: state.done.days }) : t("saved", { days: state.done.days })}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? tf("saving") : office ? t("submitFor") : t("submit")}
        </Button>
      </div>
    </form>
  );
}
