"use client";

// One class's entry form: on (with an optional last day) or off (T28).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CollectState } from "@/server/students/entry-office-actions";

export function ClassSwitch({ on, closesOn, today, action }: { on: boolean; closesOn: string; today: string; action: (prev: CollectState, f: FormData) => Promise<CollectState> }) {
  const t = useTranslations("entryOffice");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <label className="space-y-1 text-xs text-muted-foreground"><span className="block">{t("lastDay")}</span><Input type="date" name="closesOn" min={today} defaultValue={closesOn >= today ? closesOn : ""} className="h-8 w-40" /></label>
      {on && <Button type="submit" name="to" value="on" variant="outline" size="sm" disabled={pending}>{t("saveDay")}</Button>}
      <Button type="submit" name="to" value={on ? "off" : "on"} size="sm" variant={on ? "outline" : "default"} disabled={pending} data-switch={on ? "off" : "on"}>{t(on ? "turnOff" : "turnOn")}</Button>
      {state.error && <p role="alert" className="basis-full text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
    </form>
  );
}
