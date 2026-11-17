"use client";

// The school's rule for fractional marks in results (T4.20): kept as they are, .5 and above up,
// or any fraction up — each part of a subject, before the pass check and the grade. The radios
// are uncontrolled (defaultChecked), like every form here.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RoundingState } from "@/server/results/scale-actions";
import { MARKS_ROUNDINGS, type MarksRounding } from "@/server/services/gpa";

export function RoundingForm({ action, initial }: { action: (prev: RoundingState, formData: FormData) => Promise<RoundingState>; initial: MarksRounding }) {
  const t = useTranslations("gradeScales");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" id="rounding-form">
      <fieldset key={state.at ?? 0} className="space-y-2">
        <legend className="sr-only">{t("roundingTitle")}</legend>
        {MARKS_ROUNDINGS.map((r) => (
          <label key={r} className="flex items-start gap-2 text-sm">
            <input type="radio" name="rounding" value={r} defaultChecked={r === initial} className="mt-0.5 size-4 accent-primary" />
            <span>
              <span className="font-medium">{t(`roundings.${r}`)}</span>
              <span className="block text-xs text-muted-foreground">{t(`roundingHints.${r}`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>{t("save")}</Button>
        {state.saved && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("roundingSaved")}
          </span>
        )}
        {state.error && <span role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</span>}
      </div>
    </form>
  );
}
