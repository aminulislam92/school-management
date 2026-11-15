"use client";

// The marks sheet (US-7.2): one row per student, a box per part the subject has, "absent".
// Enter moves down to the same box of the next student (like a register), it doesn't send the form.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toEnglishDigits } from "@/lib/bangla";
import type { MarksFormState } from "@/server/exams/marks-actions";
import type { MarkEntry, MarkPart } from "@/server/services/marks";

export type SheetStudent = { enrollmentId: number; roll: number; name: string; studentCode: string; left: boolean; irregular?: boolean; mark: MarkEntry | null };
type Split = { writtenFull: number; writtenPass: number; mcqFull: number; mcqPass: number; practicalFull: number; practicalPass: number };

export function MarkSheetForm({ action, students, split, locked }: { action: (prev: MarksFormState, formData: FormData) => Promise<MarksFormState>; students: SheetStudent[]; split: Split; locked: boolean }) {
  const t = useTranslations("marks");
  const [state, formAction, pending] = useActionState(action, {});
  const parts = (["written", "mcq", "practical"] as const).filter((p) => split[`${p}Full`] > 0);
  const sig = students.map((s) => `${s.enrollmentId}:${JSON.stringify(s.mark)}`).join("|");

  return (
    <form action={formAction} noValidate id="mark-sheet" className="space-y-3">
      <input type="hidden" name="ids" value={students.map((s) => s.enrollmentId).join(",")} />
      <Rows key={`${state.at ?? 0}|${sig}`} students={students} split={split} parts={parts} locked={locked} state={state} />
      {!locked && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending} id="marks-submit">
            <Save className="size-4" />
            {pending ? t("saving") : t("save")}
          </Button>
          {state.changed !== undefined && (
            <span role="status" id="marks-saved" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-4" />
              {state.changed ? t("saved", { n: state.changed }) : t("nothingChanged")}
            </span>
          )}
          {state.error && (
            <span role="alert" id="marks-error" className="text-sm text-destructive">
              {t(`errors.${state.error}`)}
            </span>
          )}
        </div>
      )}
    </form>
  );
}

function Rows({ students, split, parts, locked, state }: { students: SheetStudent[]; split: Split; parts: readonly MarkPart[]; locked: boolean; state: MarksFormState }) {
  const t = useTranslations("marks");
  const format = useFormatter();
  const shown = (s: SheetStudent, p: string) => state.values?.[`${s.enrollmentId}:${p}`] ?? (s.mark?.[p as MarkPart] !== null && s.mark?.[p as MarkPart] !== undefined ? String(Number(s.mark[p as MarkPart])) : "");
  const [absent, setAbsent] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(students.map((s) => [s.enrollmentId, state.values ? state.values[`${s.enrollmentId}:absent`] === "1" : !!s.mark?.isAbsent])),
  );
  const [totals, setTotals] = useState<Record<number, number | null>>(() =>
    Object.fromEntries(students.map((s) => [s.enrollmentId, sum(parts.map((p) => shown(s, p)))])),
  );

  return (
    <div
      className="overflow-x-auto rounded-md border"
      onInput={(e) => {
        const el = e.target as HTMLInputElement;
        const m = /^(\d+):(written|mcq|practical)$/.exec(el.name);
        if (!m) return;
        const row = el.closest("tr")!;
        const values = parts.map((p) => (row.querySelector(`input[name="${m[1]}:${p}"]`) as HTMLInputElement | null)?.value ?? "");
        setTotals((x) => ({ ...x, [Number(m[1])]: sum(values) }));
      }}
      onKeyDown={(e) => {
        const el = e.target as HTMLInputElement;
        if (e.key !== "Enter" || el.type === "checkbox") return;
        e.preventDefault(); // Enter = next student, not "send"
        const cells = [...document.querySelectorAll<HTMLInputElement>(`#mark-sheet input[data-col="${el.dataset.col}"]:not(:disabled)`)];
        cells[cells.indexOf(el) + 1]?.focus();
      }}
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-14">{t("roll")}</TableHead>
            <TableHead>{t("student")}</TableHead>
            {parts.map((p) => (
              <TableHead key={p} className="text-center">
                {t(`parts.${p}`)}
                <div className="text-xs font-normal text-muted-foreground">{t("outOf", { full: split[`${p}Full`], pass: split[`${p}Pass`] })}</div>
              </TableHead>
            ))}
            <TableHead className="text-center">{t("absent")}</TableHead>
            <TableHead className="text-right">{t("total")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {students.map((s) => {
            const err = state.rows?.[s.enrollmentId];
            const isAbsent = absent[s.enrollmentId];
            return (
              <TableRow key={s.enrollmentId} data-roll={s.roll} className={err ? "bg-destructive/5" : isAbsent ? "bg-muted/40" : undefined}>
                <TableCell className="tabular-nums">{format.number(s.roll)}</TableCell>
                <TableCell>
                  <span className="font-medium">{s.name}</span> <span className="font-mono text-xs text-muted-foreground">{s.studentCode}</span>
                  {s.left && <span className="ml-1 text-xs text-muted-foreground">({t("left")})</span>}
                  {s.irregular && <span className="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100" data-irregular>{t("irregular")}</span>}
                  {err && <div role="alert" className="text-xs text-destructive">{t(`rowErrors.${err.error}`, { part: t(`parts.${err.part}`), full: split[`${err.part}Full`] })}</div>}
                </TableCell>
                {parts.map((p) => (
                  <TableCell key={p} className="px-1 text-center">
                    <Input
                      name={`${s.enrollmentId}:${p}`}
                      data-col={p}
                      inputMode="decimal"
                      autoComplete="off"
                      defaultValue={shown(s, p)}
                      disabled={locked || isAbsent}
                      aria-label={`${t("roll")} ${s.roll} ${t(`parts.${p}`)}`}
                      aria-invalid={err?.part === p}
                      className="mx-auto h-8 w-16 text-center tabular-nums"
                    />
                  </TableCell>
                ))}
                <TableCell className="text-center">
                  <input
                    type="checkbox"
                    name={`${s.enrollmentId}:absent`}
                    value="1"
                    defaultChecked={isAbsent}
                    disabled={locked}
                    onChange={(e) => setAbsent((x) => ({ ...x, [s.enrollmentId]: e.target.checked }))}
                    aria-label={`${t("roll")} ${s.roll} ${t("absent")}`}
                    className="size-4 accent-primary"
                  />
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums" data-total>
                  {isAbsent ? t("absentShort") : totals[s.enrollmentId] === null ? "—" : format.number(totals[s.enrollmentId]!, { maximumFractionDigits: 2 })}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function sum(values: string[]): number | null {
  const n = values.map((v) => toEnglishDigits(v).trim()).filter((v) => v !== "").map(Number);
  if (n.length === 0 || n.some(Number.isNaN)) return null;
  return Math.round(n.reduce((a, b) => a + b, 0) * 100) / 100;
}
