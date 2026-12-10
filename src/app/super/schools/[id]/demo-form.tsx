"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setSchoolDemoAction, type DemoSchoolState } from "@/server/super/demo-school-actions";

/** T22.1: mark a school as a demo school (its code typed again), or back to a normal school. */
export function DemoForm({ id, code, isDemo, blockers }: { id: number; code: string; isDemo: boolean; blockers: string[] }) {
  const t = useTranslations("demoSchool");
  const [state, formAction, pending] = useActionState<DemoSchoolState, FormData>(setSchoolDemoAction, {});

  return (
    <form action={formAction} className="space-y-3 text-sm">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="on" value={isDemo ? "0" : "1"} />
      <p className="text-muted-foreground">{t(isDemo ? "isOn" : "isOff")}</p>
      {!isDemo && blockers.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5 text-destructive" id="demo-blockers">
          {blockers.map((b) => (
            <li key={b}>{t(`errors.${b}`)}</li>
          ))}
        </ul>
      ) : (
        <>
          {!isDemo && (
            <div className="space-y-1.5">
              <Label htmlFor="demo-confirm">{t("confirm", { code })}</Label>
              <Input id="demo-confirm" name="confirm" key={state.at ?? "c"} defaultValue={state.error ? state.code : ""} autoComplete="off" className="font-mono" aria-invalid={state.error === "confirm"} />
            </div>
          )}
          {state.error && (
            <p className="text-destructive" role="alert">
              {t(`errors.${state.error}`)}
            </p>
          )}
          {state.at && !state.error && (
            <p role="status" className="text-emerald-700 dark:text-emerald-400">
              {t("saved")}
            </p>
          )}
          <Button type="submit" variant={isDemo ? "outline" : "default"} disabled={pending} id="demo-submit">
            {pending ? t("saving") : t(isDemo ? "turnOff" : "turnOn")}
          </Button>
        </>
      )}
    </form>
  );
}
