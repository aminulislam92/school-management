"use client";

// "Submit to Google again" on the dashboard's website card (T19.6): once a day.
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SchoolSubmitState } from "@/server/seo/search-actions";

export function AskAgainButton({ action, allowed }: { action: () => Promise<SchoolSubmitState>; allowed: boolean }) {
  const t = useTranslations("home.google");
  const te = useTranslations("superSearch.errors");
  const [busy, start] = useTransition();
  const [result, setResult] = useState<SchoolSubmitState | null>(null);
  return (
    <div className="flex flex-col items-end gap-1">
      <Button type="button" size="sm" variant="outline" id="google-ask-again" disabled={busy || !allowed || !!result?.ok} onClick={() => start(async () => setResult(await action()))}>
        <Send className="size-3.5" />
        {busy ? t("asking") : t("askAgain")}
      </Button>
      {!allowed && !result && <span className="text-xs text-muted-foreground">{t("tomorrow")}</span>}
      {result && !busy && <span role="status" className={result.ok ? "text-xs text-emerald-700 dark:text-emerald-400" : "text-xs text-destructive"}>{result.ok ? t("asked") : te(result.error ?? "google")}</span>}
    </div>
  );
}
