"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { saveStaffShiftsAction, type ShiftState } from "@/server/time-attendance/ta-settings-actions";

/** T23.1: each staff member's shift, saved together (uncontrolled selects, keyed by the result). */
export function StaffShiftsForm({ rows }: { rows: { id: number; name: string; designation: string; shift: "MORNING" | "DAY" }[] }) {
  const t = useTranslations("timeAttendance");
  const [state, action, pending] = useActionState<ShiftState, FormData>(saveStaffShiftsAction, {});
  if (!rows.length) return <p className="text-sm text-muted-foreground">{t("shifts.none")}</p>;
  return (
    <form action={action} key={state.at ?? "s"} className="space-y-3 text-sm">
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2">
            <label htmlFor={`shift-${r.id}`} className="min-w-0">
              <span className="font-medium">{r.name}</span>
              <span className="block text-xs text-muted-foreground">{r.designation}</span>
            </label>
            <select id={`shift-${r.id}`} name={`shift-${r.id}`} defaultValue={r.shift} className="h-9 rounded-md border bg-background px-2">
              <option value="MORNING">{t("shiftNames.MORNING")}</option>
              <option value="DAY">{t("shiftNames.DAY")}</option>
            </select>
          </li>
        ))}
      </ul>
      {state.at && <p role="status" className="text-emerald-700 dark:text-emerald-400">{t("shifts.saved", { n: state.changed ?? 0 })}</p>}
      <Button type="submit" variant="outline" disabled={pending}>{pending ? t("saving") : t("shifts.save")}</Button>
    </form>
  );
}
