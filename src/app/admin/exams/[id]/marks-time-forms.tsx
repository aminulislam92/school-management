"use client";

// The admin's marks-time forms on the exam page (US-7.2): the deadline, giving a teacher an
// extension (whole exam or one of their sheets), taking one back. The teacher <select> is
// uncontrolled; the component only tracks it to offer that teacher's sheets.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Clock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MarksTimeState } from "@/server/exams/marks-actions";
import { REASON_MAX } from "@/server/exams/marks-window";

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function DeadlineForm({ action, initial }: { action: (prev: MarksTimeState, formData: FormData) => Promise<MarksTimeState>; initial: string }) {
  const t = useTranslations("marksTime");
  const [state, formAction, pending] = useActionState(action, {});
  const err = state.errors?.deadline ?? state.errors?.form;
  return (
    <form action={formAction} className="space-y-2" id="deadline-form" noValidate>
      <Label htmlFor="marks-deadline" className="text-xs">{t("deadline")}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input key={state.at ?? 0} id="marks-deadline" name="deadline" type="datetime-local" defaultValue={state.values?.deadline ?? initial} className="w-56" aria-invalid={!!err} />
        <Button type="submit" size="sm" disabled={pending}>
          <Clock className="size-3.5" />
          {t("saveDeadline")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("deadlineHint")}</p>
      {err && <p role="alert" className="text-xs text-destructive">{t(`errors.${err}`)}</p>}
      {state.done && (
        <p role="status" className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-3.5" />
          {t("saved")}
        </p>
      )}
    </form>
  );
}

type Teacher = { id: number; name: string; sheets: { key: string; label: string }[] };

export function ExtensionForm({ action, teachers, defaultUntil }: { action: (prev: MarksTimeState, formData: FormData) => Promise<MarksTimeState>; teachers: Teacher[]; defaultUntil: string }) {
  const t = useTranslations("marksTime");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.errors ? state.values : undefined;
  const [staffId, setStaffId] = useState(v?.staffId ?? "");
  const [seenAt, setSeenAt] = useState(state.at);
  if (state.at !== seenAt) {
    setSeenAt(state.at);
    setStaffId(state.errors ? (state.values?.staffId ?? "") : ""); // React resets the form after an action
  }
  const sheets = teachers.find((x) => String(x.id) === staffId)?.sheets ?? [];
  const err = state.errors ?? {};
  const msg = (k: string) => err[k] && <p className="text-xs text-destructive">{t(`errors.${err[k]}`)}</p>;
  return (
    <form action={formAction} className="space-y-3" id="extension-form" noValidate>
      <div key={state.at ?? 0} className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="ext-teacher" className="text-xs">{t("teacher")}</Label>
          <select id="ext-teacher" name="staffId" defaultValue={v?.staffId ?? ""} onChange={(e) => setStaffId(e.target.value)} className={selectClass} aria-invalid={!!err.staffId}>
            <option value="">{t("pickTeacher")}</option>
            {teachers.map((x) => (
              <option key={x.id} value={x.id}>{x.name}</option>
            ))}
          </select>
          {msg("staffId")}
        </div>
        <div className="space-y-1">
          <Label htmlFor="ext-sheet" className="text-xs">{t("sheet")}</Label>
          <select key={staffId} id="ext-sheet" name="sheet" defaultValue={v?.staffId === staffId ? (v?.sheet ?? "") : ""} className={selectClass} aria-invalid={!!err.sheet}>
            <option value="">{t("wholeExam")}</option>
            {sheets.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
          {msg("sheet")}
        </div>
        <div className="space-y-1">
          <Label htmlFor="ext-until" className="text-xs">{t("until")}</Label>
          <Input id="ext-until" name="until" type="datetime-local" defaultValue={v?.until ?? defaultUntil} aria-invalid={!!err.until} />
          {msg("until")}
        </div>
        <div className="space-y-1">
          <Label htmlFor="ext-reason" className="text-xs">{t("reason")}</Label>
          <Input id="ext-reason" name="reason" maxLength={REASON_MAX} defaultValue={v?.reason ?? ""} placeholder={t("reasonPlaceholder")} aria-invalid={!!err.reason} />
          {msg("reason")}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant="outline" disabled={pending} id="extension-submit">{t("grant")}</Button>
        {err.form && <span role="alert" className="text-xs text-destructive">{t(`errors.${err.form}`)}</span>}
        {state.done && (
          <span role="status" className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-3.5" />
            {t("granted")}
          </span>
        )}
      </div>
    </form>
  );
}

export function RevokeButton({ action, id }: { action: (prev: { error?: string; at?: number }, formData: FormData) => Promise<{ error?: string; at?: number }>; id: number }) {
  const t = useTranslations("marksTime");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="inline-flex items-center gap-1">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" size="sm" variant="ghost" disabled={pending} className="h-6 px-1.5 text-xs" aria-label={t("revoke")}>
        <X className="size-3.5" />
        {t("revoke")}
      </Button>
      {state.error && <span role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</span>}
    </form>
  );
}

/** ADMIN: answer one waiting request — approve until a time, or decline with an optional note. */
export function DecideForm({ action, defaultUntil }: { action: (prev: MarksTimeState, formData: FormData) => Promise<MarksTimeState>; defaultUntil: string }) {
  const t = useTranslations("marksTime");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.errors ? state.values : undefined;
  const err = state.errors ?? {};
  return (
    <form action={formAction} className="space-y-2" data-decide-form noValidate>
      <div key={state.at ?? 0} className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <Input name="until" type="datetime-local" defaultValue={v?.until ?? defaultUntil} aria-label={t("until")} aria-invalid={!!err.until} className="h-7 text-xs" />
        <Button type="submit" name="decision" value="approve" size="sm" disabled={pending} className="h-7">{t("approve")}</Button>
        <Input name="note" maxLength={200} defaultValue={v?.note ?? ""} placeholder={t("declineNote")} aria-label={t("declineNote")} className="h-7 text-xs" />
        <Button type="submit" name="decision" value="decline" size="sm" variant="outline" disabled={pending} className="h-7">{t("decline")}</Button>
      </div>
      {err.until && <p role="alert" className="text-xs text-destructive">{t(`errors.${err.until}`)}</p>}
      {err.form && <p role="alert" className="text-xs text-destructive">{t(`errors.${err.form}`)}</p>}
    </form>
  );
}
