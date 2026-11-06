"use client";

// The school's levels (T6.7): tick what the school may teach. Each level shows its classes and
// its students this session; a level with students can't be switched off.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { setSchoolLevelsAction, type LevelsState } from "@/server/super/school-levels-actions";
import type { LevelRow } from "@/server/super/school-levels";

export function LevelsForm({ schoolId, rows }: { schoolId: number; rows: LevelRow[] }) {
  const t = useTranslations("schoolLevels");
  const tl = useTranslations("schools.levels");
  const [state, formAction, pending] = useActionState<LevelsState, FormData>(setSchoolLevelsAction.bind(null, schoolId), {});
  return (
    <form action={formAction} className="space-y-3" id="levels-form">
      <fieldset key={state.at ?? 0} className="space-y-2">
        <legend className="sr-only">{t("title")}</legend>
        {rows.map((r) => (
          <label key={r.level} className="flex items-start gap-2 rounded-md border p-2.5 text-sm has-checked:border-primary" data-level={r.level}>
            <input type="checkbox" name="levels" value={r.level} defaultChecked={r.on} className="mt-0.5 size-4 accent-primary" />
            <span className="flex-1">
              <span className="font-medium">{tl(r.level)}</span>
              <span className="block text-xs text-muted-foreground">
                {r.classes === 0 ? t("noClasses") : t("line", { classes: r.classes, students: r.students })}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
      <Button type="submit" disabled={pending}>{t("save")}</Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive" id="levels-error">
          {state.error === "hasStudents" ? t("errors.hasStudents", { level: tl(state.level ?? "PRIMARY"), n: state.students ?? 0 }) : t(`errors.${state.error}`)}
        </p>
      )}
      {state.saved && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="levels-saved">{t("saved")}</p>}
    </form>
  );
}
