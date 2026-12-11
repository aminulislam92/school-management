"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DemoResetState } from "@/server/super/demo-fill-actions";

/** T22.5: "Reset now" — the school's code typed again; afterwards what happened. */
export function DemoResetForm({ action, code, last }: { action: (p: DemoResetState, f: FormData) => Promise<DemoResetState>; code: string; last: string | null }) {
  const t = useTranslations("demoReset");
  const [state, formAction, pending] = useActionState<DemoResetState, FormData>(action, {});
  const r = state.result;
  return (
    <form action={formAction} className="space-y-3 rounded-md border border-destructive/40 p-3 text-sm" id="demo-reset">
      <p className="font-medium">{t("title")}</p>
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
      {last && !r && <p className="text-xs text-muted-foreground">{last}</p>}
      <div className="space-y-1.5">
        <Label htmlFor="reset-confirm">{t("confirm", { code })}</Label>
        <Input id="reset-confirm" name="confirm" key={state.at ?? "c"} defaultValue={state.code ?? ""} autoComplete="off" className="font-mono" aria-invalid={r?.ok === false && r.error === "confirm"} />
      </div>
      {pending && <p role="status">{t("running")}</p>}
      {r && !pending && (r.ok ? (
        <div role="status" className="space-y-1 text-emerald-700 dark:text-emerald-400">
          <p>{t("done", { rows: r.report.rows, files: r.report.files, seconds: Math.round(r.report.ms / 1000) })}</p>
          {r.report.steps.filter((s) => !s.ok).map((s) => (
            <p key={s.step} className="text-destructive">{t("stepFailed", { step: s.step, error: s.ok ? "" : s.error })}</p>
          ))}
        </div>
      ) : (
        <p role="alert" className="text-destructive">{t(`errors.${r.error}`)}{r.message ? `: ${r.message}` : ""}</p>
      ))}
      <Button type="submit" variant="destructive" size="sm" disabled={pending} id="demo-reset-submit">
        {pending ? t("running") : t("submit")}
      </Button>
    </form>
  );
}
