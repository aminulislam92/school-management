"use client";

// The day sheet: one row per staff member with four choices. Everyone starts as
// "present" (when nothing is saved yet), so the admin only changes the exceptions. Staff with
// approved leave that day (T8) start as "leave" and keep it when "all present" is clicked.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, CheckCheck } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import type { StaffAttendanceState } from "@/server/staff/attendance-actions";
import { ATTENDANCE_STATUSES } from "@/server/services/attendance";

type Row = { id: number; name: string; designation: string; isActive: boolean; status: string | null; onLeave: boolean };

// Colour of the chosen status.
const STATUS_STYLE: Record<string, string> = {
  PRESENT: "has-[:checked]:bg-emerald-600 has-[:checked]:text-white has-[:checked]:border-emerald-600",
  LATE: "has-[:checked]:bg-amber-500 has-[:checked]:text-white has-[:checked]:border-amber-500",
  ABSENT: "has-[:checked]:bg-red-600 has-[:checked]:text-white has-[:checked]:border-red-600",
  LEAVE: "has-[:checked]:bg-sky-600 has-[:checked]:text-white has-[:checked]:border-sky-600",
};

export function StaffDayForm({ action, rows }: { action: (prev: StaffAttendanceState, formData: FormData) => Promise<StaffAttendanceState>; rows: Row[] }) {
  const t = useTranslations("staffAttendance");
  const [state, formAction, pending] = useActionState(action, {});
  // After a failed save, put back what was picked; otherwise what is saved (or "present").
  const picked = (r: Row) => (state.error ? state.values?.[`s:${r.id}`] : undefined) ?? r.status ?? (r.onLeave ? "LEAVE" : "PRESENT");

  return (
    <form action={formAction} className="space-y-3" id="day-form">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t("defaultPresent")}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={(e) => {
            // Radios are uncontrolled (see CLAUDE.md), so set them on the page directly.
            e.currentTarget.form?.querySelectorAll<HTMLInputElement>('li:not([data-on-leave]) input[type=radio][value="PRESENT"]').forEach((r) => (r.checked = true));
          }}
        >
          <CheckCheck className="size-4" />
          {t("allPresent")}
        </Button>
      </div>

      <ul className="divide-y rounded-md border">
        {rows.map((r) => (
          <li key={r.id} data-staff={r.id} data-on-leave={r.onLeave ? "" : undefined} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-medium">
                {r.name}
                {!r.isActive && <span className="ml-2 text-xs font-normal text-muted-foreground">({t("inactive")})</span>}
                {r.onLeave && <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-normal text-sky-800 dark:bg-sky-950 dark:text-sky-200">{t("onLeave")}</span>}
              </p>
              <p className="text-xs text-muted-foreground">{r.designation}</p>
            </div>
            <fieldset key={`${state.at ?? 0}:${r.status ?? ""}`} className="flex flex-wrap gap-1">
              <legend className="sr-only">{r.name}</legend>
              {ATTENDANCE_STATUSES.map((s) => (
                <label
                  key={s}
                  className={cn(
                    "cursor-pointer rounded-md border px-3 py-1.5 text-sm select-none hover:bg-muted has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                    STATUS_STYLE[s],
                  )}
                >
                  <input type="radio" name={`s:${r.id}`} value={s} defaultChecked={picked(r) === s} className="sr-only" />
                  {t(`status.${s}`)}
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {t("save")}
        </Button>
        {state.changed !== undefined && !state.error && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {state.changed ? t("saved", { n: state.changed }) : t("unchanged")}
          </span>
        )}
        {state.error && (
          <span role="alert" className="text-sm text-destructive">
            {t(`errors.${state.error}`)}
          </span>
        )}
      </div>
    </form>
  );
}
