"use client";

// One class's final-result method (US-7.4): annual only (one exam) or weighted (several exams,
// adding up to 100%), and the grade scale. The total of the weights shows while typing.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Save, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toEnglishDigits } from "@/lib/bangla";
import type { ConfigFormState } from "@/server/results/config-actions";
import { RESULT_METHODS } from "@/server/results/config-schema";

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

type Exam = { id: number; name: string };
type Initial = { method: string; finalExamId: number | null; gradeScaleId: number; weights: { examId: number; weight: number }[] };

export function ConfigForm({
  action, exams, scales, others, initial, classNames,
}: {
  action: (prev: ConfigFormState, formData: FormData) => Promise<ConfigFormState>;
  exams: Exam[];
  scales: { id: number; name: string }[];
  others: { id: number; name: string }[]; // other classes of the session: "also for"
  initial: Initial;
  classNames: Record<number, string>;
}) {
  const t = useTranslations("resultConfig");
  const [state, formAction, pending] = useActionState(action, {});
  const list = (ids: number[]) => ids.map((id) => classNames[id] ?? id).join(", ");
  return (
    <form action={formAction} noValidate className="space-y-4" id="config-form">
      <Fields key={state.at ?? 0} exams={exams} scales={scales} others={others} initial={initial} state={state} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="config-submit">
          <Save className="size-4" />
          {pending ? t("saving") : t("save")}
        </Button>
        {state.saved && (
          <span role="status" id="config-saved" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("saved", { classes: list(state.saved) })}
          </span>
        )}
      </div>
      {state.skipped && state.skipped.length > 0 && <p className="text-sm text-amber-700 dark:text-amber-400" id="config-skipped">{t("skipped", { classes: list(state.skipped) })}</p>}
      {state.reprocess && state.reprocess.length > 0 && (
        <p className="flex items-center gap-1 text-sm text-amber-700 dark:text-amber-400" id="config-reprocess">
          <TriangleAlert className="size-4" />
          {t("reprocess", { classes: list(state.reprocess) })}
        </p>
      )}
      {state.errors?.form && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.errors.form}`)}</p>}
    </form>
  );
}

function Fields({ exams, scales, others, initial, state }: { exams: Exam[]; scales: { id: number; name: string }[]; others: { id: number; name: string }[]; initial: Initial; state: ConfigFormState }) {
  const t = useTranslations("resultConfig");
  const format = useFormatter();
  const v = state.values;
  const err = state.errors ?? {};
  const [method, setMethod] = useState(v?.method ?? initial.method);
  const weightOf = (id: number) => v?.[`weight:${id}`] ?? String(initial.weights.find((w) => w.examId === id)?.weight ?? "");
  const [weights, setWeights] = useState<Record<number, string>>(() => Object.fromEntries(exams.map((e) => [e.id, weightOf(e.id)])));
  const total = Object.values(weights).reduce((s, w) => s + (Number(toEnglishDigits(w)) || 0), 0);
  const msg = (f: string) => err[f] && <p className="text-xs text-destructive">{t(`errors.${err[f]}`, { total: format.number(state.total ?? total) })}</p>;

  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("method")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {RESULT_METHODS.map((m) => (
            <label key={m} className="flex cursor-pointer gap-2 rounded-md border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
              <input type="radio" name="method" value={m} defaultChecked={method === m} onChange={() => setMethod(m)} className="mt-0.5 size-4 accent-primary" />
              <span>
                <span className="font-medium">{t(`methods.${m}`)}</span>
                <span className="block text-xs text-muted-foreground">{t(`methodHints.${m}`)}</span>
              </span>
            </label>
          ))}
        </div>
        {msg("method")}
      </fieldset>

      {method === "FINAL_ONLY" ? (
        <div className="space-y-1">
          <Label htmlFor="c-final">{t("finalExam")}</Label>
          <select id="c-final" name="finalExamId" defaultValue={v?.finalExamId ?? String(initial.finalExamId ?? exams.at(-1)?.id ?? "")} aria-invalid={!!err.finalExamId} className={selectClass}>
            <option value="">{t("pickExam")}</option>
            {exams.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          {msg("finalExamId")}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("weights")}</p>
          <div className="divide-y rounded-md border" id="weights">
            {exams.map((e) => (
              <div key={e.id} className="flex items-center gap-3 px-3 py-2">
                <Label htmlFor={`w-${e.id}`} className="flex-1 font-normal">
                  {e.name}
                </Label>
                <Input
                  id={`w-${e.id}`}
                  name={`weight:${e.id}`}
                  inputMode="decimal"
                  defaultValue={weights[e.id]}
                  onChange={(x) => setWeights((w) => ({ ...w, [e.id]: x.target.value }))}
                  placeholder="0"
                  className="h-8 w-20 text-right tabular-nums"
                  aria-invalid={!!err.weights}
                />
                <span className="text-sm text-muted-foreground">%</span>
              </div>
            ))}
            <div className="flex items-center justify-between px-3 py-2 text-sm font-medium">
              <span>{t("total")}</span>
              <span id="weight-total" className={Math.round(total * 100) === 10000 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>
                {format.number(total, { maximumFractionDigits: 2 })}%
              </span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("weightsHint")}</p>
          {msg("weights")}
        </div>
      )}

      <div className="space-y-1">
        <Label htmlFor="c-scale">{t("scale")}</Label>
        <select id="c-scale" name="gradeScaleId" defaultValue={v?.gradeScaleId ?? String(initial.gradeScaleId)} aria-invalid={!!err.gradeScaleId} className={selectClass}>
          {scales.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {msg("gradeScaleId")}
      </div>

      {others.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("alsoFor")}</legend>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
            {others.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="also" value={c.id} defaultChecked={state.also?.includes(c.id)} className="size-4 accent-primary" />
                {c.name}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t("alsoHint")}</p>
        </fieldset>
      )}
    </div>
  );
}
