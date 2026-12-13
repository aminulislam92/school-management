"use client";

// The home page signboard's border (website settings): still, a running light, chasing lights or a
// glint — each with a small live sample. Uncontrolled radios keyed by the result's time (CLAUDE.md
// forms rule).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SIGNBOARD_BORDERS } from "@/server/school/signboard";
import { saveSignboardAction, type SignboardFormState } from "@/server/school/website-actions";

export function SignboardForm({ border, theme }: { border: string; theme: React.CSSProperties }) {
  const t = useTranslations("websiteSettings.signboard");
  const [state, action, pending] = useActionState<SignboardFormState, FormData>(saveSignboardAction, {});
  const v = state.values?.border ?? border;
  return (
    <Card id="signboard-settings">
      <CardHeader>
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <CardDescription>{t("hint")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          <fieldset key={`b:${state.at ?? 0}`} className="grid gap-2">
            <legend className="sr-only">{t("title")}</legend>
            {SIGNBOARD_BORDERS.map((b) => (
              <label key={b} className="flex cursor-pointer flex-col gap-2 rounded-md border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5">
                {/* a small sample of the board, in the school's colours */}
                <span className="site-signboard block shadow-sm" data-border={b} style={theme} aria-hidden>
                  <span className="block bg-[var(--site-main)] px-3 py-2 text-xs font-semibold text-white">{t("sample")}</span>
                </span>
                <span className="flex gap-2">
                  <input type="radio" name="border" value={b} defaultChecked={v === b} className="mt-1" />
                  <span>
                    <span className="block font-medium">{t(`borders.${b}.name`)}</span>
                    <span className="block text-xs text-muted-foreground">{t(`borders.${b}.hint`)}</span>
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <p className="text-xs text-muted-foreground">{t("motionNote")}</p>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
            {state.saved && <span className="text-sm text-emerald-700">{t("saved")}</span>}
            {state.error && <span className="text-sm text-destructive">{t("error")}</span>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
