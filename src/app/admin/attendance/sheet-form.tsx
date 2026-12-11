"use client";

// A section's attendance on a phone. Everyone starts "present" (when nothing is saved yet),
// so the teacher only taps the absent ones. A bar at the bottom counts as they tap and
// holds the save button, so it's always within reach of the thumb. Students with approved
// leave that day (T8.6) start as "leave" and keep it when "all present" is tapped.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCheck, CheckCircle2 } from "lucide-react";
import { cn } from "cn";
import { AutoSmsNote } from "@/components/auto-sms-note";
import { Button } from "@/components/ui/button";
import type { AttendanceState } from "@/server/attendance/attendance-actions";
import { ATTENDANCE_STATUSES } from "@/server/services/attendance";

type Row = { enrollmentId: number; roll: number; name: string; studentCode: string; status: string | null; onLeave: boolean; inAt?: Date | null };
type Counts = Record<string, number>;

const CHECKED: Record<string, string> = {
  PRESENT: "has-[:checked]:bg-emerald-600 has-[:checked]:text-white has-[:checked]:border-emerald-600",
  ABSENT: "has-[:checked]:bg-red-600 has-[:checked]:text-white has-[:checked]:border-red-600",
  LATE: "has-[:checked]:bg-amber-500 has-[:checked]:text-white has-[:checked]:border-amber-500",
  LEAVE: "has-[:checked]:bg-sky-600 has-[:checked]:text-white has-[:checked]:border-sky-600",
};

function countOf(form: HTMLFormElement): Counts {
  const c: Counts = { PRESENT: 0, ABSENT: 0, LATE: 0, LEAVE: 0 };
  for (const [k, v] of new FormData(form).entries()) if (k.startsWith("e:")) c[String(v)]++;
  return c;
}

export function AttendanceSheetForm({
  action,
  rows,
}: {
  action: (prev: AttendanceState, formData: FormData) => Promise<AttendanceState>;
  rows: Row[];
}) {
  const t = useTranslations("attendancePage");
  const ts = useTranslations("staffAttendance");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  // After a failed save, put back what was tapped; otherwise what is saved (or "present").
  const picked = (r: Row) => (state.error ? state.values?.[`e:${r.enrollmentId}`] : undefined) ?? r.status ?? (r.onLeave ? "LEAVE" : "PRESENT");
  const first: Counts = { PRESENT: 0, ABSENT: 0, LATE: 0, LEAVE: 0 };
  for (const r of rows) first[picked(r)]++;
  const [counts, setCounts] = useState<Counts | null>(null);
  // After each save the radios are re-created from what is saved: count from that again.
  const [seenAt, setSeenAt] = useState(state.at);
  if (state.at !== seenAt) {
    setSeenAt(state.at);
    setCounts(null);
  }
  const shown = counts ?? first;

  return (
    <form action={formAction} id="sheet" onChange={(e) => setCounts(countOf(e.currentTarget))} className="space-y-3 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t("tapAbsent")}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={(e) => {
            const form = e.currentTarget.form!;
            // Radios are uncontrolled (see CLAUDE.md): set them on the page, then recount.
            form.querySelectorAll<HTMLInputElement>('li:not([data-on-leave]) input[type=radio][value="PRESENT"]').forEach((r) => (r.checked = true));
            setCounts(countOf(form));
          }}
        >
          <CheckCheck className="size-4" />
          {ts("allPresent")}
        </Button>
      </div>

      <ul className="divide-y rounded-md border">
        {rows.map((r) => (
          <li key={r.enrollmentId} data-roll={r.roll} data-on-leave={r.onLeave ? "" : undefined} className="flex items-center gap-3 px-3 py-2">
            <span className="w-8 shrink-0 text-center text-lg font-semibold tabular-nums" aria-label={t("roll", { n: r.roll })}>
              {format.number(r.roll)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{r.name}</p>
              <p className="font-mono text-xs text-muted-foreground">
                {r.studentCode}
                {r.onLeave && <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 font-sans text-sky-800 dark:bg-sky-950 dark:text-sky-200">{ts("onLeave")}</span>}
                {r.inAt && <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 font-sans text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{t("punchedAt", { time: format.dateTime(r.inAt, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }) })}</span>}
              </p>
            </div>
            <fieldset key={`${state.at ?? 0}:${r.status ?? ""}`} className="flex shrink-0 gap-1">
              <legend className="sr-only">{r.name}</legend>
              {ATTENDANCE_STATUSES.map((s) => (
                <label
                  key={s}
                  title={ts(`status.${s}`)}
                  className={cn(
                    "flex size-9 cursor-pointer items-center justify-center rounded-md border text-sm select-none hover:bg-muted has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 sm:w-auto sm:px-3",
                    CHECKED[s],
                  )}
                >
                  <input type="radio" name={`e:${r.enrollmentId}`} value={s} defaultChecked={picked(r) === s} className="sr-only" />
                  <span className="sm:hidden">{ts(`short.${s}`)}</span>
                  <span className="hidden sm:inline">{ts(`status.${s}`)}</span>
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ul>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 px-4 py-2 backdrop-blur md:sticky md:-mx-0 md:rounded-md md:border">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-1">
          <p id="live-count" className="flex-1 text-sm tabular-nums">
            {t("live", { present: shown.PRESENT, absent: shown.ABSENT, late: shown.LATE, leave: shown.LEAVE })}
          </p>
          {state.changed !== undefined && !state.error && !pending && (
            <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-4" />
              {state.changed ? t("saved", { n: state.changed }) : ts("unchanged")}
            </span>
          )}
          {!state.error && !pending && <AutoSmsNote sms={state.sms} kind="absent" className="basis-full" />}
          {state.error && (
            <span role="alert" className="text-sm text-destructive">
              {t(`errors.${state.error}`)}
            </span>
          )}
          <Button type="submit" disabled={pending}>
            {pending ? t("saving") : t("save")}
          </Button>
        </div>
      </div>
    </form>
  );
}
