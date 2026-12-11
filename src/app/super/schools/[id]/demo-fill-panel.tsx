"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { DemoFillState } from "@/server/super/demo-fill-actions";

export type DemoStepRow = { step: string; last: { at: string; summary: string | null; error: string | null } | null };

const line = (s: Record<string, unknown>) => Object.entries(s).map(([k, v]) => `${k}: ${String(v)}`).join(", ");

/** T22.3: each demo with its button, when it last ran and how it went. One at a time. */
export function DemoFillPanel({ action, rows }: { action: (prev: DemoFillState, f: FormData) => Promise<DemoFillState>; rows: DemoStepRow[] }) {
  const t = useTranslations("demoFill");
  const [state, formAction, pending] = useActionState<DemoFillState, FormData>(action, {});
  return (
    <>
    {pending && <p role="status" className="mb-2 rounded-md bg-muted px-3 py-2 text-sm">{t("running")}</p>}
    <ol className="divide-y text-sm" id="demo-steps">
      {rows.map((r, i) => {
        const now = state.step === r.step ? state.result : undefined;
        return (
          <li key={r.step} className="flex flex-wrap items-start justify-between gap-2 py-2.5" data-step={r.step}>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="font-medium">
                {i + 1}. {t(`steps.${r.step}.name`)}
              </div>
              <div className="text-xs text-muted-foreground">{t(`steps.${r.step}.needs`)}</div>
              {now ? (
                now.ok ? (
                  <div role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{t("done", { what: line(now.summary) || "—" })}</div>
                ) : (
                  <div role="alert" className="text-xs text-destructive">{t(`errors.${now.error}`)}{now.message ? `: ${now.message}` : ""}</div>
                )
              ) : r.last ? (
                <div className={r.last.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                  {r.last.error ? t("lastFailed", { at: r.last.at, error: r.last.error }) : t("lastRun", { at: r.last.at, what: r.last.summary || "—" })}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">{t("never")}</div>
              )}
            </div>
            <form action={formAction}>
              <input type="hidden" name="step" value={r.step} />
              <Button type="submit" size="sm" variant="outline" disabled={pending}>
                {t("run")}
              </Button>
            </form>
          </li>
        );
      })}
    </ol>
    </>
  );
}

