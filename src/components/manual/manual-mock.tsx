"use client";

// "নকল স্ক্রিনে অনুশীলন" (T24.2): a picture of the real page (scripts/manual-shots.ts) and the
// chapter's tour one step at a time — the reader presses the place on the picture where they would
// press on the real page. A wrong press rings the right place; the last step says well done.
// Nothing happens on the real site: it is only a picture.
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MockScreen } from "@/server/manual/shots";
import { press, START, toPercent } from "./mock-rules";

export function ManualMock({ screen }: { screen: MockScreen }) {
  const t = useTranslations("manual.mock");
  const format = useFormatter();
  const [state, setState] = useState(START);
  const step = screen.steps[state.at];
  const total = screen.steps.length;
  const go = (right: boolean) => setState((s) => press(s, right, total));

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5" id="manual-mock" aria-labelledby="manual-mock-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="manual-mock-title" className="text-lg font-semibold">{t("title")}</h2>
        <Button type="button" variant="ghost" size="sm" onClick={() => setState(START)} className="gap-1.5">
          <RotateCcw className="size-4" aria-hidden />{t("again")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      <div role="status" aria-live="polite" className={`rounded-lg p-3 text-base ${state.done ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100" : "bg-muted"}`}>
        {state.done ? (
          <span className="inline-flex items-center gap-2 font-medium"><CheckCircle2 className="size-5" aria-hidden />{t("done")}</span>
        ) : (
          <>
            <span className="mr-2 text-sm text-muted-foreground">{t("step", { n: state.at + 1, total })}</span>
            {step.text}
            {state.missed && <span className="mt-1 block text-sm font-medium text-amber-700 dark:text-amber-400">{t("wrong")}</span>}
          </>
        )}
      </div>
      {/* the picture: a press anywhere but the right part counts as a miss */}
      <div className="relative overflow-hidden rounded-lg border" onClick={() => go(false)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the manual's own pictures (public/manual/shots) */}
        <img src={screen.src} width={screen.width} height={screen.height} alt={t("alt")} loading="lazy" className="block h-auto w-full select-none" draggable={false} />
        {!state.done && (
          <button
            type="button"
            aria-label={t("pressHere", { text: step.text })}
            onClick={(e) => { e.stopPropagation(); go(true); }}
            style={toPercent(step.box, screen.width, screen.height)}
            className={`absolute cursor-pointer rounded-md outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${state.missed ? "animate-pulse ring-4 ring-amber-500 ring-offset-2" : ""}`}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("note", { n: format.number(total) })}</p>
    </section>
  );
}
