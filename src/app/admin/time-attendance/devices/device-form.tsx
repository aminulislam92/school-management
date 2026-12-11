"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DeviceState } from "@/server/time-attendance/devices-actions";

type Saved = { serial: string; name: string; audience: string; isActive: boolean } | null;

/** T23.2: a machine — serial, name, whose, on/off. A new one: the form empties after saving. */
export function DeviceForm({ action, saved }: { action: (p: DeviceState, f: FormData) => Promise<DeviceState>; saved: Saved }) {
  const t = useTranslations("timeAttendance.devices");
  const [state, formAction, pending] = useActionState<DeviceState, FormData>(action, {});
  const v = state.values ?? (saved ? { ...saved, isActive: saved.isActive ? "on" : "" } : null);
  const err = (k: string) => state.errors?.[k] && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.errors[k]}`)}</p>;
  return (
    <form action={formAction} key={state.at ?? "d"} className="space-y-3 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`serial-${saved?.serial ?? "new"}`}>{t("serial")}</Label>
          <Input id={`serial-${saved?.serial ?? "new"}`} name="serial" defaultValue={v?.serial ?? ""} className="font-mono uppercase" autoComplete="off" aria-invalid={!!state.errors?.serial} />
          <p className="text-xs text-muted-foreground">{t("serialHint")}</p>
          {err("serial")}
        </div>
        <div className="space-y-1">
          <Label htmlFor={`name-${saved?.serial ?? "new"}`}>{t("name")}</Label>
          <Input id={`name-${saved?.serial ?? "new"}`} name="name" defaultValue={v?.name ?? ""} placeholder={t("namePlaceholder")} maxLength={60} aria-invalid={!!state.errors?.name} />
          {err("name")}
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`aud-${saved?.serial ?? "new"}`}>{t("audience")}</Label>
        <select id={`aud-${saved?.serial ?? "new"}`} name="audience" defaultValue={v?.audience ?? "ALL"} className="h-9 rounded-md border bg-background px-2">
          {(["ALL", "STAFF", "STUDENTS"] as const).map((a) => (
            <option key={a} value={a}>{t(`audiences.${a}`)}</option>
          ))}
        </select>
        {err("audience")}
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="isActive" defaultChecked={v ? v.isActive === "on" : true} className="size-4 accent-primary" />
        {t("isActive")}
      </label>
      {err("form")}
      {state.saved && <p role="status" className="text-emerald-700 dark:text-emerald-400">{t("saved")}</p>}
      <Button type="submit" size="sm" disabled={pending}>{pending ? t("saving") : t(saved ? "save" : "addButton")}</Button>
    </form>
  );
}
