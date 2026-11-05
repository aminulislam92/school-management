"use client";

// "Process results" (US-7.5). With marks still missing the button asks for a tick first:
// those students get F in that subject until the marks come and the result is processed again.
import { useActionState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Cog } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProcessState } from "@/server/results/process-actions";

export function ProcessButton({ action, missing, again }: { action: (prev: ProcessState, formData: FormData) => Promise<ProcessState>; missing: number; again: boolean }) {
  const t = useTranslations("resultProcess");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" id="process-form">
      {missing > 0 && (
        <label className="flex items-start gap-2 rounded-md border border-amber-500/50 p-3 text-sm">
          <input type="checkbox" name="anyway" value="1" className="mt-0.5 size-4 accent-primary" />
          <span>{t("anyway", { n: missing })}</span>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="process-submit">
          <Cog className="size-4" />
          {pending ? t("processing") : again ? t("processAgain") : t("process")}
        </Button>
        {state.done && (
          <span role="status" id="process-done" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("done", { students: state.done.students, passed: state.done.passed })}
          </span>
        )}
        {state.error && (
          <span role="alert" id="process-error" className="text-sm text-destructive">
            {t(`errors.${state.error}`, { n: format.number(state.missing ?? 0) })}
          </span>
        )}
      </div>
    </form>
  );
}
