"use client";

// The exam routine's forms (T9.2): the exam's usual sitting, the "one subject, every class"
// table (date and own sitting per subject), and publishing the routine as a notice.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Clock, Megaphone, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PublishState, RoutineFormState, SittingState } from "@/server/exams/routine-actions";

type Action<S> = (prev: S, formData: FormData) => Promise<S>;

function Saved({ text }: { text: string }) {
  return (
    <p role="status" className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="size-3.5" />
      {text}
    </p>
  );
}

export function SittingForm({ action, start, end }: { action: Action<SittingState>; start: string; end: string }) {
  const t = useTranslations("examRoutine");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.error ? state.values : undefined;
  return (
    <form action={formAction} className="space-y-2" id="sitting-form" noValidate>
      <div key={state.at ?? 0} className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="sit-start" className="text-xs">{t("start")}</Label>
          <Input id="sit-start" name="start" type="time" defaultValue={v?.start ?? start} className="w-32" aria-invalid={!!state.error} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="sit-end" className="text-xs">{t("end")}</Label>
          <Input id="sit-end" name="end" type="time" defaultValue={v?.end ?? end} className="w-32" aria-invalid={!!state.error} />
        </div>
        <Button type="submit" size="sm" disabled={pending}>
          <Clock className="size-3.5" />
          {t("saveSitting")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("sittingHint")}</p>
      {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.saved && <Saved text={t("saved")} />}
    </form>
  );
}

export type SubjectRow = {
  subjectId: number; code: string; name: string; classes: string; date: string; mixedDate: boolean; start: string; end: string; mixedTime: boolean;
};

export function RoutineForm({ action, rows, min, max }: { action: Action<RoutineFormState>; rows: SubjectRow[]; min?: string; max?: string }) {
  const t = useTranslations("examRoutine");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.errors ? state.values : undefined;
  const val = (id: number, k: string, d: string) => v?.[`s:${id}:${k}`] ?? d;
  return (
    <form action={formAction} className="space-y-3" id="routine-form" noValidate>
      <input type="hidden" name="ids" value={rows.map((r) => r.subjectId).join(",")} />
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">{t("subject")}</th>
              <th className="px-3 py-2 font-medium">{t("classes")}</th>
              <th className="px-3 py-2 font-medium">{t("date")}</th>
              <th className="px-3 py-2 font-medium">{t("ownSitting")}</th>
            </tr>
          </thead>
          <tbody key={state.at ?? 0} className="divide-y">
            {rows.map((r) => {
              const err = state.errors?.[r.subjectId];
              return (
                <tr key={r.subjectId} data-subject={r.code} className="align-top">
                  <td className="px-3 py-2">
                    <div className="font-medium">{r.code}</div>
                    <div className="max-w-56 text-xs break-words text-muted-foreground">{r.name}</div>
                  </td>
                  <td className="max-w-48 px-3 py-2 text-xs break-words text-muted-foreground">{r.classes}</td>
                  <td className="px-3 py-2">
                    <Input name={`s:${r.subjectId}:date`} type="date" min={min} max={max} defaultValue={val(r.subjectId, "date", r.date)} className="w-40" aria-invalid={err === "date"} aria-label={t("dateOf", { code: r.code })} />
                    {r.mixedDate && (
                      <>
                        <input type="hidden" name={`s:${r.subjectId}:mixedDate`} value="1" />
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{t("mixedDate")}</p>
                      </>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <Input name={`s:${r.subjectId}:start`} type="time" defaultValue={val(r.subjectId, "start", r.start)} className="w-28" aria-invalid={err === "time" || err === "endBeforeStart"} aria-label={t("startOf", { code: r.code })} />
                      <span className="text-muted-foreground">–</span>
                      <Input name={`s:${r.subjectId}:end`} type="time" defaultValue={val(r.subjectId, "end", r.end)} className="w-28" aria-invalid={err === "time" || err === "endBeforeStart"} aria-label={t("endOf", { code: r.code })} />
                    </div>
                    {r.mixedTime && (
                      <>
                        <input type="hidden" name={`s:${r.subjectId}:mixedTime`} value="1" />
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{t("mixedTime")}</p>
                      </>
                    )}
                    {err && <p role="alert" className="mt-1 text-xs text-destructive">{t(`errors.${err}`)}</p>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          <Save className="size-3.5" />
          {t("saveRoutine")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("routineHint")}</p>
      </div>
      {state.errors?.[0] && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.errors[0]}`)}</p>}
      {state.changed !== undefined && <Saved text={t("routineSaved", { n: state.changed })} />}
    </form>
  );
}

export function PublishForm({ action, disabled }: { action: Action<PublishState>; disabled: boolean }) {
  const t = useTranslations("examRoutine");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2" id="publish-form">
      <label key={state.at ?? 0} className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="onWebsite" defaultChecked className="size-4" />
        {t("onWebsite")}
      </label>
      <Button type="submit" size="sm" variant="outline" disabled={pending || disabled}>
        <Megaphone className="size-3.5" />
        {pending ? t("publishing") : t("publish")}
      </Button>
      <p className="text-xs text-muted-foreground">{t("publishHint")}</p>
      {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.noticeId && (
        <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="mr-1 inline size-3.5" />
          {t("published")}{" "}
          <a href={`/admin/notices/${state.noticeId}`} className="underline">{t("openNotice")}</a>
        </p>
      )}
    </form>
  );
}
