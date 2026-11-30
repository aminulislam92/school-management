"use client";

// Class plan forms (T15.2): the plan (save as a draft, or hand in; the same plan for other
// sections), the reviewer's answer (T15.3), how the class went (T15.5), and the school's choices. Uncontrolled fields keyed by the save; what was typed comes back.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, CornerUpLeft, Save, Send, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { LessonPlanFormState, LessonReviewState, LessonSettingsState, TaughtState } from "@/server/lessons/lesson-plan-actions";
import { FIELD_MAX, NOTE_MAX, TAUGHT, TAUGHT_NOTE_MAX, TOPIC_MAX } from "@/server/services/lesson-plan";

type Fields = { topic: string; outcomes: string; method: string; materials: string; assessment: string };

export function LessonPlanForm({
  action, hidden, saved, others, approval,
}: {
  action: (p: LessonPlanFormState, f: FormData) => Promise<LessonPlanFormState>;
  hidden: { kind: string; date: string; sectionId: number; subjectId: number };
  saved: Fields;
  others: { sectionId: number; label: string }[];
  approval: boolean;
}) {
  const t = useTranslations("lessonPlans");
  const [state, formAction, pending] = useActionState(action, {});
  const v: Fields = state.values ? { topic: state.values.topic ?? "", outcomes: state.values.outcomes ?? "", method: state.values.method ?? "", materials: state.values.materials ?? "", assessment: state.values.assessment ?? "" } : saved;
  const k = state.at ?? 0;
  const area = (name: keyof Fields, rows = 3) => (
    <div className="space-y-1.5">
      <Label htmlFor={`lp-${name}`}>{t(`fields.${name}`)}</Label>
      <Textarea key={`${name}-${k}`} id={`lp-${name}`} name={name} rows={rows} defaultValue={v[name]} maxLength={FIELD_MAX} placeholder={t(`hints.${name}`)} aria-invalid={state.error === name} />
    </div>
  );
  return (
    <form action={formAction} className="space-y-4" id="lesson-plan-form" noValidate>
      <input type="hidden" name="kind" value={hidden.kind} />
      <input type="hidden" name="date" value={hidden.date} />
      <input type="hidden" name="sectionId" value={hidden.sectionId} />
      <input type="hidden" name="subjectId" value={hidden.subjectId} />
      <div className="space-y-1.5">
        <Label htmlFor="lp-topic">{t("fields.topic")}</Label>
        <Input key={`topic-${k}`} id="lp-topic" name="topic" defaultValue={v.topic} maxLength={TOPIC_MAX} placeholder={t("hints.topic")} aria-invalid={state.error === "topic"} />
      </div>
      {area("outcomes")}
      {area("method", 4)}
      <div className="grid gap-4 md:grid-cols-2">
        {area("materials", 2)}
        {area("assessment", 2)}
      </div>
      {others.length > 0 && (
        <fieldset className="space-y-2 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">{t("alsoFor")}</legend>
          <div className="flex flex-wrap gap-3">
            {others.map((o) => (
              <label key={`${o.sectionId}-${k}`} className="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" name="alsoSections" value={o.sectionId} className="size-4" />
                {o.label}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t("alsoHint")}</p>
        </fieldset>
      )}
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.done && (
        <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400" id="lesson-plan-done">
          <CheckCircle2 className="size-4" />
          {t(`done.${state.done}`)}
          {(state.copied ?? 0) > 0 && ` ${t("copied", { n: state.copied ?? 0 })}`}
          {(state.skipped ?? 0) > 0 && ` ${t("skipped", { n: state.skipped ?? 0 })}`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="save" variant="outline" disabled={pending} id="lesson-plan-save">
          <Save className="size-4" />
          {t("saveDraft")}
        </Button>
        <Button type="submit" name="intent" value="submit" disabled={pending} id="lesson-plan-submit">
          <Send className="size-4" />
          {approval ? t("submit") : t("publish")}
        </Button>
      </div>
    </form>
  );
}

export function LessonSettingsForm({ action, saved }: { action: (p: LessonSettingsState, f: FormData) => Promise<LessonSettingsState>; saved: { mode: string; approval: boolean; showFull: boolean } }) {
  const t = useTranslations("lessonPlans.settings");
  const [state, formAction, pending] = useActionState(action, {});
  const k = state.at ?? 0;
  return (
    <form action={formAction} className="space-y-3" id="lesson-settings-form">
      <div key={k} className="space-y-3">
        <label className="flex items-center gap-2 text-sm">
          {t("mode")}
          <select name="mode" defaultValue={saved.mode} className="h-8 rounded-md border bg-transparent px-2 text-sm">
            <option value="WEEKLY">{t("weekly")}</option>
            <option value="DAILY">{t("daily")}</option>
          </select>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="approval" defaultChecked={saved.approval} className="mt-0.5 size-4" />
          <span>{t("approval")}</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="showFull" defaultChecked={saved.showFull} className="mt-0.5 size-4" />
          <span>{t("showFull")}</span>
        </label>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          <Save className="size-3.5" />
          {t("save")}
        </Button>
        {state.done && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("saved")}</span>}
      </div>
    </form>
  );
}

/** The reviewer's answer: approve, or return with a note (a note is needed to return). */
export function LessonReviewForm({ action, id }: { action: (p: LessonReviewState, f: FormData) => Promise<LessonReviewState>; id: number }) {
  const t = useTranslations("lessonPlans.review");
  const [state, formAction, pending] = useActionState(action, {});
  if (state.done) {
    return <p role="status" id="lesson-review-done" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t(`done.${state.done}`)}</p>;
  }
  return (
    <form action={formAction} className="space-y-3" id="lesson-review-form">
      <input type="hidden" name="id" value={id} />
      <div className="space-y-1.5">
        <Label htmlFor="lp-review-note">{t("note")}</Label>
        <Textarea key={state.at ?? 0} id="lp-review-note" name="note" rows={3} maxLength={NOTE_MAX} defaultValue={state.note ?? ""} placeholder={t("noteHint")} aria-invalid={state.error === "note"} />
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decision" value="approve" disabled={pending} id="lesson-review-approve">
          <ThumbsUp className="size-4" />
          {t("approve")}
        </Button>
        <Button type="submit" name="decision" value="return" variant="outline" disabled={pending} id="lesson-review-return">
          <CornerUpLeft className="size-4" />
          {t("return")}
        </Button>
      </div>
    </form>
  );
}

/** After the class (T15.5): taught, partly, or not (why / what is left), and the rest into the next class. */
export function TaughtForm({ action, id, saved }: { action: (p: TaughtState, f: FormData) => Promise<TaughtState>; id: number; saved: { taught: string | null; note: string | null } }) {
  const t = useTranslations("lessonPlans.taught");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? { taught: saved.taught ?? "", note: saved.note ?? "", carry: false };
  const [choice, setChoice] = useState(v.taught);
  const k = state.at ?? 0;
  const c = state.done ? state.carried : null;
  return (
    <form action={formAction} className="space-y-3" id="lesson-taught-form">
      <input type="hidden" name="id" value={id} />
      <div key={`t-${k}`} className="flex flex-wrap gap-4" role="radiogroup" aria-label={t("title")}>
        {TAUGHT.map((x) => (
          <label key={x} className="inline-flex items-center gap-2 text-sm">
            <input type="radio" name="taught" value={x} defaultChecked={v.taught === x} onChange={() => setChoice(x)} className="size-4" />
            {t(`options.${x}`)}
          </label>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="lp-taught-note">{choice === "NOT_DONE" ? t("noteWhy") : t("noteLeft")}</Label>
        <Textarea key={`n-${k}`} id="lp-taught-note" name="note" rows={2} maxLength={TAUGHT_NOTE_MAX} defaultValue={v.note} placeholder={t("noteHint")} aria-invalid={state.error === "note"} />
      </div>
      {choice !== "DONE" && choice !== "" && (
        <label key={`c-${k}`} className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="carry" defaultChecked={v.carry} className="mt-0.5 size-4" />
          <span>{t("carry")}</span>
        </label>
      )}
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.done && (
        <p role="status" id="lesson-taught-done" className="inline-flex flex-wrap items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
          {t("saved")}
          {c && c.how !== "none" && ` ${t(`carried.${c.how}`, { date: format.dateTime(new Date(`${c.date}T00:00:00Z`), { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }) })}`}
          {c && c.how === "none" && ` ${t("carried.none")}`}
        </p>
      )}
      <Button type="submit" size="sm" disabled={pending} id="lesson-taught-save">
        <Save className="size-3.5" />
        {t("save")}
      </Button>
    </form>
  );
}
