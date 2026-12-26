"use client";

// The website's result search (/results), in the website settings: on or off, the date of birth
// asked or not, marks (and the marksheet PDF) or only grades. Each result can still be kept off
// the website from its own page. Uncontrolled boxes keyed by the result's time (CLAUDE.md forms rule).
import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { saveResultSearchAction, type ResultSearchFormState } from "@/server/school/website-actions";

export function ResultSearchForm({ on, needDob, showMarks }: { on: boolean; needDob: boolean; showMarks: boolean }) {
  const t = useTranslations("websiteSettings.resultSearch");
  const [state, action, pending] = useActionState<ResultSearchFormState, FormData>(saveResultSearchAction, {});
  const box = (name: string, checked: boolean, label: string, hint: string) => (
    <label className="flex cursor-pointer gap-2 rounded-md border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5">
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-0.5 size-4 accent-primary" id={`rs-${name}`} />
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
  return (
    <Card id="result-search-settings">
      <CardHeader>
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <CardDescription>{t("hint")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-3">
          <div key={`r:${state.at ?? 0}`} className="grid gap-2">
            {box("showResults", on, t("on"), t("onHint"))}
            {box("resultsNeedDob", needDob, t("needDob"), t("needDobHint"))}
            {box("resultsShowMarks", showMarks, t("showMarks"), t("showMarksHint"))}
          </div>
          <p className="text-xs text-muted-foreground">
            {t("perResult")}{" "}
            {on && <Link href="/results" target="_blank" className="font-medium text-foreground underline underline-offset-4">{t("open")}</Link>}
          </p>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
            {state.saved && <span className="text-sm text-emerald-700" role="status">{t("saved")}</span>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
