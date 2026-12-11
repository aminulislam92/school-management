"use client";

// A day's correction (T23.5): status, in/out times for a present/late day, and the reason (kept
// and logged). Uncontrolled fields, keyed by the result's time (CLAUDE.md forms rule).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CorrectState } from "@/server/time-attendance/staff-days-actions";

type Props = {
  action: (prev: CorrectState, fd: FormData) => Promise<CorrectState>;
  idPrefix: string;
  saved: { status: string; inTime: string; outTime: string };
};

const STATUSES = ["PRESENT", "LATE", "ABSENT", "LEAVE"] as const;

export function CorrectForm({ action, idPrefix, saved }: Props) {
  const t = useTranslations("timeAttendance.staffDays");
  const ts = useTranslations("staffAttendance.status");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? { ...saved, reason: "" };
  const err = (k: string) => state.errors?.[k] && <span className="block text-xs text-destructive">{t(`errors.${state.errors[k]}`)}</span>;
  return (
    <form action={formAction} className="grid gap-2 sm:grid-cols-[auto_auto_auto_1fr_auto] sm:items-end">
      <label className="space-y-1 text-xs">
        <span className="block">{t("status")}</span>
        <select key={state.at} id={`${idPrefix}-status`} name="status" defaultValue={v.status || "PRESENT"} className="h-8 rounded-md border bg-background px-2 text-sm">
          {STATUSES.map((s) => <option key={s} value={s}>{ts(s)}</option>)}
        </select>
        {err("status")}
      </label>
      <label className="space-y-1 text-xs">
        <span className="block">{t("in")}</span>
        <Input key={state.at} id={`${idPrefix}-in`} type="time" name="inTime" defaultValue={v.inTime} className="h-8 w-28" />
        {err("inTime")}
      </label>
      <label className="space-y-1 text-xs">
        <span className="block">{t("out")}</span>
        <Input key={state.at} id={`${idPrefix}-out`} type="time" name="outTime" defaultValue={v.outTime} className="h-8 w-28" />
        {err("outTime")}
      </label>
      <label className="space-y-1 text-xs">
        <span className="block">{t("reason")}</span>
        <Input key={state.at} id={`${idPrefix}-reason`} name="reason" defaultValue={v.reason} maxLength={200} required className="h-8" />
        {err("reason")}{err("date")}{err("staffId")}
      </label>
      <Button type="submit" size="sm" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
      {state.ok && <p className="text-xs text-emerald-700 sm:col-span-5">{t("saved")}</p>}
    </form>
  );
}
