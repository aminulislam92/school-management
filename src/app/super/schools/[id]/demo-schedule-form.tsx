"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DemoScheduleState } from "@/server/super/demo-fill-actions";

type Saved = { isOn: boolean; mode: string; time: string; everyHours: number; weekday: number; steps: string[] | null };
const select = "h-9 rounded-md border bg-background px-2 text-sm";

/** T22.6: when the demo school resets itself. Uncontrolled fields, keyed by the result (forms rule in CLAUDE.md). */
export function DemoScheduleForm({ action, saved, steps }: { action: (p: DemoScheduleState, f: FormData) => Promise<DemoScheduleState>; saved: Saved; steps: { key: string; name: string }[] }) {
  const t = useTranslations("demoSchedule");
  const [state, formAction, pending] = useActionState<DemoScheduleState, FormData>(action, {});
  const v = state.values;
  const startMode = v?.mode ?? saved.mode;
  const [mode, setMode] = useState(startMode); // only to show the fields of the chosen kind
  const on = (k: string) => (v ? v.steps.includes(k) : saved.steps === null || saved.steps.includes(k));
  const err = (k: string) => state.errors?.[k] && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.errors[k]}`)}</p>;
  return (
    <form action={formAction} className="space-y-4 text-sm" id="demo-schedule-form" key={state.at ?? "s"}>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="isOn" defaultChecked={v ? v.isOn === "on" : saved.isOn} className="size-4 accent-primary" />
        {t("isOn")}
      </label>
      <fieldset className="space-y-1.5">
        <legend className="mb-1 font-medium">{t("how")}</legend>
        {(["DAILY", "EVERY_HOURS", "WEEKLY"] as const).map((m) => (
          <label key={m} className="flex items-center gap-2">
            <input type="radio" name="mode" value={m} defaultChecked={startMode === m} onChange={() => setMode(m)} className="size-4 accent-primary" />
            {t(`modes.${m}`)}
          </label>
        ))}
        {err("mode")}
      </fieldset>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="demo-time">{t(mode === "EVERY_HOURS" ? "from" : "time")}</Label>
          <Input id="demo-time" name="time" type="time" defaultValue={v?.time ?? saved.time} className="w-32" aria-invalid={!!state.errors?.time} />
        </div>
        {mode === "EVERY_HOURS" && (
          <div className="space-y-1">
            <Label htmlFor="demo-every">{t("every")}</Label>
            <select id="demo-every" name="everyHours" defaultValue={v?.everyHours ?? String(saved.everyHours)} className={select}>
              <option value="6">{t("hours", { n: 6 })}</option>
              <option value="12">{t("hours", { n: 12 })}</option>
            </select>
          </div>
        )}
        {mode === "WEEKLY" && (
          <div className="space-y-1">
            <Label htmlFor="demo-day">{t("day")}</Label>
            <select id="demo-day" name="weekday" defaultValue={v?.weekday ?? String(saved.weekday)} className={select}>
              {[6, 0, 1, 2, 3, 4, 5].map((d) => (
                <option key={d} value={d}>{t(`days.${d}`)}</option>
              ))}
            </select>
          </div>
        )}
      </div>
      {err("time")}
      {err("everyHours")}
      {err("weekday")}
      <p className="text-xs text-muted-foreground">{t("zone")}</p>
      <fieldset className="space-y-1">
        <legend className="mb-1 font-medium">{t("steps")}</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {steps.map((s) => (
            <label key={s.key} className="flex items-center gap-2">
              <input type="checkbox" name="steps" value={s.key} defaultChecked={on(s.key)} className="size-4 accent-primary" />
              {s.name}
            </label>
          ))}
        </div>
        {err("steps")}
      </fieldset>
      {err("form")}
      {state.saved && <p role="status" className="text-emerald-700 dark:text-emerald-400">{t("saved")}</p>}
      <Button type="submit" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
    </form>
  );
}
