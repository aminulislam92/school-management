"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveTaSettingsAction, type TaState } from "@/server/time-attendance/ta-settings-actions";
import { METHODS, type TaSettings } from "@/server/time-attendance/ta-rules";

/** T23.1: the rules. Uncontrolled fields keyed by the result; after a failed save the typed values come back. */
export function TaSettingsForm({ saved, templates }: { saved: TaSettings; templates: number }) {
  const t = useTranslations("timeAttendance");
  const [state, action, pending] = useActionState<TaState, FormData>(saveTaSettingsAction, {});
  const v = state.values;
  const val = (k: keyof TaSettings) => (v ? String((v as Record<string, unknown>)[k] ?? "") : String(saved[k]));
  const err = (k: string) => state.errors?.[k] && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.errors[k]}`)}</p>;
  const time = (k: keyof TaSettings) => (
    <div className="space-y-1">
      <Label htmlFor={`ta-${k}`}>{t(`fields.${k}`)}</Label>
      <Input id={`ta-${k}`} name={k} type="time" defaultValue={val(k)} className="w-32" aria-invalid={!!state.errors?.[k]} />
      {err(k)}
    </div>
  );
  const num = (k: keyof TaSettings) => (
    <div className="space-y-1">
      <Label htmlFor={`ta-${k}`}>{t(`fields.${k}`)}</Label>
      <Input id={`ta-${k}`} name={k} type="number" inputMode="numeric" defaultValue={val(k)} className="w-28" aria-invalid={!!state.errors?.[k]} />
      <p className="text-xs text-muted-foreground">{t(`help.${k}`)}</p>
      {err(k)}
    </div>
  );
  const methods = (k: "staffMethods" | "studentMethods") => {
    const on = (m: string) => (v ? v[k].includes(m) : saved[k].includes(m as never));
    return (
      <fieldset className="space-y-1">
        <legend className="mb-1 font-medium">{t(`fields.${k}`)}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {METHODS.map((m) => (
            <label key={m} className="flex items-center gap-2">
              <input type="checkbox" name={k} value={m} defaultChecked={on(m)} className="size-4 accent-primary" />
              {t(`methods.${m}`)}
            </label>
          ))}
        </div>
        {err(k)}
      </fieldset>
    );
  };
  const box = (k: "smsArrival" | "smsDeparture" | "bioSync") => (
    <label className="flex items-start gap-2">
      <input type="checkbox" name={k} defaultChecked={v ? v[k] === "on" : saved[k]} className="mt-0.5 size-4 accent-primary" />
      <span>
        {t(`fields.${k}`)}
        <span className="block text-xs text-muted-foreground">{t(`help.${k}`)}</span>
      </span>
    </label>
  );

  return (
    <form action={action} id="ta-settings" key={state.at ?? "f"} className="space-y-6 text-sm">
      <Card>
        <CardHeader><CardTitle>{t("sections.staff")}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="font-medium">{t("shiftNames.MORNING")}</p>
              <div className="flex gap-3">{time("morningStart")}{time("morningEnd")}</div>
            </div>
            <div className="space-y-2">
              <p className="font-medium">{t("shiftNames.DAY")}</p>
              <div className="flex gap-3">{time("dayStart")}{time("dayEnd")}</div>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {num("graceMinutes")}
            {num("halfDayAfterMinutes")}
            {num("earlyLeaveMinutes")}
            {num("lateToAbsent")}
          </div>
          {methods("staffMethods")}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{t("sections.students")}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-4">{time("studentMorningLate")}{time("studentDayLate")}</div>
          {methods("studentMethods")}
          <div className="space-y-2">
            {box("smsArrival")}
            {box("smsDeparture")}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{t("sections.punches")}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {num("exitAfterMinutes")}
          {box("bioSync")}
          {templates > 0 && <p className="text-xs text-muted-foreground">{t("templatesKept", { n: templates })}</p>}
        </CardContent>
      </Card>
      {state.saved && <p role="status" className="text-emerald-700 dark:text-emerald-400">{t("saved")}</p>}
      {state.errors && <p role="alert" className="text-destructive">{t("fix")}</p>}
      <Button type="submit" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
    </form>
  );
}
