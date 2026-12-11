"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { importCardsAction, type CardState, type ImportState } from "@/server/time-attendance/people-actions";

/** T23.3: one person's card number (empty = none). */
export function CardForm({ action, card }: { action: (p: CardState, f: FormData) => Promise<CardState>; card: string | null }) {
  const t = useTranslations("timeAttendance.people");
  const [state, formAction, pending] = useActionState<CardState, FormData>(action, {});
  return (
    <form action={formAction} key={state.at ?? "c"} className="flex items-center gap-1">
      <Input name="card" defaultValue={state.error ? state.value : (card ?? "")} inputMode="numeric" className="h-8 w-32 font-mono" aria-label={t("cols.card")} aria-invalid={!!state.error} />
      <Button type="submit" size="sm" variant="ghost" disabled={pending}>{t("saveCard")}</Button>
      {state.error && <span role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</span>}
      {state.saved && <span role="status" className="text-xs text-emerald-700 dark:text-emerald-400">✓</span>}
    </form>
  );
}

/** T23.3: the Excel (or CSV) with its card column filled in. */
export function ImportCardsForm() {
  const t = useTranslations("timeAttendance.people");
  const [state, formAction, pending] = useActionState<ImportState, FormData>(importCardsAction, {});
  return (
    <form action={formAction} key={state.at ?? "i"} className="space-y-2 text-sm">
      <input type="file" name="file" accept=".xlsx,.csv" className="block text-sm" />
      {state.error && (
        <div role="alert" className="space-y-1 text-destructive">
          <p>{t(`errors.${state.error}`)}</p>
          {state.lines && (
            <ul className="list-disc pl-5">
              {state.lines.slice(0, 20).map((l) => <li key={l.line}>{t("lineError", { line: l.line, why: t(`lineWhy.${l.why}`) })}</li>)}
            </ul>
          )}
        </div>
      )}
      {state.changed !== undefined && <p role="status" className="text-emerald-700 dark:text-emerald-400">{t("imported", { n: state.changed })}</p>}
      <Button type="submit" size="sm" disabled={pending}>{pending ? t("importing") : t("import")}</Button>
    </form>
  );
}
