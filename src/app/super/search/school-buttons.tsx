"use client";

// One school's buttons on /super/search (T19.6): submit its sitemap again, or ask Google now.
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { RefreshCw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SchoolSubmitState } from "@/server/seo/search-actions";

export function SchoolButtons({ schoolId, submitted, disabled, act }: { schoolId: number; submitted: boolean; disabled: boolean; act: (schoolId: number, kind: "submit" | "refresh") => Promise<SchoolSubmitState> }) {
  const t = useTranslations("superSearch.schools");
  const te = useTranslations("superSearch.errors");
  const [busy, start] = useTransition();
  const [result, setResult] = useState<SchoolSubmitState | null>(null);
  const run = (kind: "submit" | "refresh") => start(async () => setResult(await act(schoolId, kind)));
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-1">
        <Button type="button" size="sm" variant="outline" disabled={busy || disabled} onClick={() => run("submit")} data-act="submit">
          <Send className="size-3.5" />
          {t(submitted ? "submitAgain" : "submit")}
        </Button>
        {submitted && (
          <Button type="button" size="sm" variant="ghost" disabled={busy || disabled} onClick={() => run("refresh")} data-act="refresh" title={t("checkNow")}>
            <RefreshCw className={busy ? "size-3.5 animate-spin" : "size-3.5"} />
            <span className="sr-only sm:not-sr-only">{t("checkNow")}</span>
          </Button>
        )}
      </div>
      {result && !busy && (
        <span role="status" className={result.ok ? "text-xs text-emerald-700 dark:text-emerald-400" : "text-xs text-destructive"}>
          {result.ok ? t("done") : te(result.error ?? "google")}
        </span>
      )}
    </div>
  );
}
