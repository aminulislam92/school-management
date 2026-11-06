"use client";

// One section's week: a row per period (with its times), a column per school day; each cell a
// subject, a teacher (filled in from the section's subject teacher when a subject is chosen) and
// a room. Uncontrolled fields; after a failed save the server sends the typed values back.
import { useActionState, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Minus, Plus, Save, TriangleAlert } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import type { RoutineState } from "@/server/academic/routine-actions";
import { MAX_PERIODS } from "@/server/services/routine";

type Opt = { id: number; label: string };
type Props = {
  action: (prev: RoutineState, f: FormData) => Promise<RoutineState>;
  days: { key: string; label: string }[];
  subjects: Opt[];
  staff: Opt[];
  teacherOf: Record<number, number>;
  initial: Record<string, string>;
  initialPeriods: number;
};
const sel = "h-7 w-full min-w-28 rounded-md border border-input bg-transparent px-1.5 text-xs outline-none focus-visible:border-ring";

export function RoutineGrid({ action, days, subjects, staff, teacherOf, initial, initialPeriods }: Props) {
  const t = useTranslations("routinePage");
  const bn = useLocale() === "bn";
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? initial;
  const [n, setN] = useState(state.periods ?? initialPeriods);
  const form = useRef<HTMLFormElement>(null);
  const clash = (day: string, p: number) => state.clashes?.find((c) => c.day === day && c.periodNo === p);
  const staffName = (id: number) => staff.find((s) => s.id === id)?.label ?? "";
  const fillTeacher = (day: string, p: number, subjectId: string) => {
    const el = form.current?.elements.namedItem(`c:${day}:${p}:staff`) as HTMLSelectElement | null;
    const who = teacherOf[Number(subjectId)];
    if (el && !el.value && who) el.value = String(who);
  };
  return (
    <form ref={form} action={formAction} className="space-y-3" id="routine-form">
      <input type="hidden" name="periods" value={n} />
      <div className="overflow-x-auto rounded-md border" key={state.at ?? 0}>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-muted/50">
              <th className="w-28 border-b p-2 text-left text-xs font-medium">{t("period")}</th>
              {days.map((d) => <th key={d.key} className="border-b border-l p-2 text-left text-xs font-medium">{d.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: n }, (_, i) => i + 1).map((p) => (
              <tr key={p} className="align-top" data-period={p}>
                <td className="border-b p-2">
                  <div className="text-xs font-medium">{t("periodNo", { n: p })}</div>
                  <input type="time" name={`t:${p}:start`} defaultValue={v[`t:${p}:start`] ?? ""} className={cn(sel, "mt-1 min-w-0")} aria-label={t("start")} />
                  <input type="time" name={`t:${p}:end`} defaultValue={v[`t:${p}:end`] ?? ""} className={cn(sel, "mt-1 min-w-0")} aria-label={t("end")} />
                  {state.times?.[p] && <p className="mt-1 text-xs text-destructive" role="alert">{t(`timeErrors.${state.times[p]}`)}</p>}
                </td>
                {days.map((d) => {
                  const c = clash(d.key, p);
                  return (
                    <td key={d.key} className={cn("space-y-1 border-b border-l p-1.5", c && "bg-destructive/10")} data-cell={`${d.key}:${p}`}>
                      <select name={`c:${d.key}:${p}:subject`} defaultValue={v[`c:${d.key}:${p}:subject`] ?? ""} className={sel} onChange={(e) => fillTeacher(d.key, p, e.target.value)} aria-label={t("subject")}>
                        <option value="">—</option>
                        {subjects.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                      </select>
                      <select name={`c:${d.key}:${p}:staff`} defaultValue={v[`c:${d.key}:${p}:staff`] ?? ""} className={sel} aria-label={t("teacher")}>
                        <option value="">{t("noTeacher")}</option>
                        {staff.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                      </select>
                      <input name={`c:${d.key}:${p}:room`} defaultValue={v[`c:${d.key}:${p}:room`] ?? ""} maxLength={20} placeholder={t("room")} className={cn(sel, "min-w-0")} aria-label={t("room")} />
                      {c && <p className="text-xs text-destructive" role="alert">{t("clash", { teacher: staffName(c.staffId), where: bn ? c.where.bn : c.where.en })}</p>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setN((x) => Math.min(MAX_PERIODS, x + 1))} disabled={n >= MAX_PERIODS} id="add-period"><Plus className="size-3.5" />{t("addPeriod")}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setN((x) => Math.max(1, x - 1))} disabled={n <= 1}><Minus className="size-3.5" />{t("removePeriod")}</Button>
        <Button type="submit" disabled={pending} className="ml-auto" id="routine-save"><Save className="size-4" />{pending ? t("saving") : t("save")}</Button>
      </div>
      {state.clashes && state.clashes.length > 0 && (
        <p role="alert" className="flex items-center gap-2 text-sm text-destructive" id="routine-clashes"><TriangleAlert className="size-4" />{t("clashes", { n: state.clashes.length })}</p>
      )}
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.done && <p role="status" className="flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400" id="routine-saved"><CheckCircle2 className="size-4" />{t(`done.${state.done}`)}</p>}
      <p className="text-xs text-muted-foreground">{t("gridHint")}</p>
    </form>
  );
}
