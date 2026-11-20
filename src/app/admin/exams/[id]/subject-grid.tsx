"use client";

// One class's subjects in this exam: date and the marks split (written / MCQ / practical, full
// and pass). An empty pass mark becomes 33%. The total updates while typing.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toEnglishDigits } from "@/lib/bangla";
import type { GridState, ResetState } from "@/server/exams/exam-actions";
import { SPLIT_FIELDS } from "@/server/exams/exam-schema";
import { MARKS_MODES } from "@/server/services/exam-rules";

export type GridRow = {
  id: number; code: string; name: string; irregularOnly?: boolean; examDate: string | null; marks: number;
  // T9.1: the exam's switches (only a compulsory subject has marks / counts)
  compulsory: boolean; marksMode: string; counts: boolean; inRoutine: boolean;
  writtenFull: number; writtenPass: number; mcqFull: number; mcqPass: number; practicalFull: number; practicalPass: number;
};

export function SubjectGrid({ action, rows }: { action: (prev: GridState, formData: FormData) => Promise<GridState>; rows: GridRow[] }) {
  const t = useTranslations("exams");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  const value = (r: GridRow, f: string) => state.values?.[`${r.id}:${f}`] ?? String((r as Record<string, unknown>)[f] ?? "");
  const totalOf = (r: GridRow) => r.writtenFull + r.mcqFull + r.practicalFull;
  const [totals, setTotals] = useState<Record<number, number>>(() => Object.fromEntries(rows.map((r) => [r.id, totalOf(r)])));
  const sig = rows.map((r) => `${r.id}:${totalOf(r)}:${r.writtenPass}:${r.mcqPass}:${r.practicalPass}:${r.examDate}:${r.marksMode}:${r.counts}:${r.inRoutine}`).join(",");
  // after a refused save the boxes show what was sent (an unticked box isn't sent at all)
  const ticked = (r: GridRow, f: "counts" | "inRoutine") => (state.values ? state.values[`${r.id}:${f}`] === "on" : r[f]);

  const recount = (form: HTMLFormElement, id: number) => {
    const n = (f: string) => Number(toEnglishDigits((form.elements.namedItem(`${id}:${f}`) as HTMLInputElement | null)?.value ?? "")) || 0;
    setTotals((x) => ({ ...x, [id]: n("writtenFull") + n("mcqFull") + n("practicalFull") }));
  };

  return (
    <form
      action={formAction}
      noValidate
      id="subject-grid"
      className="space-y-3"
      onInput={(e) => {
        const m = /^(\d+):\w+Full$/.exec((e.target as HTMLInputElement).name ?? "");
        if (m) recount(e.currentTarget, Number(m[1]));
      }}
    >
      <input type="hidden" name="ids" value={rows.map((r) => r.id).join(",")} />
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead rowSpan={2}>{t("subject")}</TableHead>
              <TableHead rowSpan={2}>{t("examDate")}</TableHead>
              <TableHead colSpan={2} className="text-center">{t("parts.written")}</TableHead>
              <TableHead colSpan={2} className="text-center">{t("parts.mcq")}</TableHead>
              <TableHead colSpan={2} className="text-center">{t("parts.practical")}</TableHead>
              <TableHead rowSpan={2} className="text-right">{t("total")}</TableHead>
              <TableHead rowSpan={2}>{t("rules")}</TableHead>
            </TableRow>
            <TableRow>
              {["written", "mcq", "practical"].flatMap((p) => [
                <TableHead key={`${p}f`} className="text-center text-xs">{t("full")}</TableHead>,
                <TableHead key={`${p}p`} className="text-center text-xs">{t("pass")}</TableHead>,
              ])}
            </TableRow>
          </TableHeader>
          <TableBody key={`${state.at ?? 0}|${sig}`}>
            {rows.map((r) => {
              const error = state.errors?.[r.id];
              return (
                <TableRow key={r.id} data-subject={r.code} className={error ? "bg-destructive/5" : undefined}>
                  <TableCell>
                    <span className="font-medium">{r.name}</span> <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                    {r.irregularOnly && (
                      <span className="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100" title={t("irregularOnlyHint")} data-irregular-only>
                        {t("irregularOnly")}
                      </span>
                    )}
                    {r.marks > 0 && <div className="text-xs text-muted-foreground">{t("marksEntered", { n: r.marks })}</div>}
                    {error && <div className="text-xs text-destructive" role="alert">{t(`gridErrors.${error}`)}</div>}
                  </TableCell>
                  <TableCell>
                    <Input type="date" name={`${r.id}:examDate`} defaultValue={value(r, "examDate")} className="h-7 w-32 px-1.5 text-xs" aria-label={t("examDate")} />
                  </TableCell>
                  {SPLIT_FIELDS.map((f) => (
                    <TableCell key={f} className="px-1">
                      <Input
                        name={`${r.id}:${f}`}
                        inputMode="numeric"
                        defaultValue={value(r, f)}
                        aria-label={`${r.name} ${f}`}
                        aria-invalid={!!error}
                        className={`h-7 w-12 px-1 text-center tabular-nums ${f.endsWith("Pass") ? "text-muted-foreground" : ""}`}
                      />
                    </TableCell>
                  ))}
                  <TableCell className="text-right font-medium tabular-nums" data-total>
                    {format.number(totals[r.id] ?? totalOf(r))}
                  </TableCell>
                  <TableCell className="min-w-40 space-y-1 text-xs" data-rules>
                    <input type="hidden" name={`${r.id}:rules`} value="1" />
                    {r.compulsory && (
                      <>
                        <select name={`${r.id}:marksMode`} defaultValue={value(r, "marksMode")} aria-label={t("marksMode")} className="h-7 w-full rounded-md border border-input bg-transparent px-1 text-xs">
                          {MARKS_MODES.map((m) => (
                            <option key={m} value={m}>
                              {t(`marksModes.${m}`)}
                            </option>
                          ))}
                        </select>
                        <label className="flex items-center gap-1.5" title={t("countsHint")}>
                          <input type="checkbox" name={`${r.id}:counts`} defaultChecked={ticked(r, "counts")} className="size-3.5" />
                          {t("countsShort")}
                        </label>
                      </>
                    )}
                    <label className="flex items-center gap-1.5" title={t("inRoutineHint")}>
                      <input type="checkbox" name={`${r.id}:inRoutine`} defaultChecked={ticked(r, "inRoutine")} className="size-3.5" />
                      {t("inRoutineShort")}
                    </label>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">{t("gridHint")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="grid-submit">
          <Save className="size-4" />
          {pending ? t("saving") : t("saveSubjects")}
        </Button>
        {state.changed !== undefined && (
          <span role="status" id="grid-saved" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {state.changed ? t("subjectsSaved", { n: state.changed }) : t("nothingChanged")}
          </span>
        )}
        {state.errors && <span className="text-sm text-destructive">{t("gridHasErrors")}</span>}
      </div>
    </form>
  );
}

export function ResetButton({ action }: { action: (prev: ResetState) => Promise<ResetState> }) {
  const t = useTranslations("exams");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2" id="reset-form">
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        <RotateCcw className="size-3.5" />
        {t("reset")}
      </Button>
      {state.updated !== undefined && <span role="status" className="text-xs text-muted-foreground" id="reset-done">{t("resetDone", { updated: state.updated, added: state.added ?? 0 })}</span>}
    </form>
  );
}
