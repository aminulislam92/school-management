"use client";

// The slider's animation and time (website settings): four effects with a word on which pictures
// each suits, and how long each picture stays. Uncontrolled fields keyed by the result's time
// (CLAUDE.md forms rule): radios with defaultChecked, a select with defaultValue.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SLIDER_EFFECTS, SLIDER_SECONDS } from "@/server/school/slider-settings";
import { saveSliderSettingsAction, type SliderFormState } from "@/server/school/website-actions";

export function SliderSettingsForm({ effect, seconds }: { effect: string; seconds: number }) {
  const t = useTranslations("websiteSettings.slider");
  const [state, action, pending] = useActionState<SliderFormState, FormData>(saveSliderSettingsAction, {});
  const v = state.values ?? { effect, seconds: String(seconds) };
  return (
    <Card id="slider-settings">
      <CardHeader>
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <CardDescription>{t("hint")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-4">
          <fieldset key={`e:${state.at ?? 0}`} className="grid gap-2 sm:grid-cols-2">
            <legend className="sr-only">{t("effect")}</legend>
            {SLIDER_EFFECTS.map((e) => (
              <label key={e} className="flex cursor-pointer gap-2 rounded-md border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5">
                <input type="radio" name="effect" value={e} defaultChecked={v.effect === e} className="mt-1" />
                <span>
                  <span className="block font-medium">{t(`effects.${e}.name`)}</span>
                  <span className="block text-xs text-muted-foreground">{t(`effects.${e}.hint`)}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            {t("seconds")}
            <select key={`s:${state.at ?? 0}`} name="seconds" defaultValue={v.seconds} className="h-9 rounded-md border bg-background px-2 text-sm">
              {SLIDER_SECONDS.map((s) => <option key={s} value={s}>{t("secondsN", { n: s })}</option>)}
            </select>
          </label>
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
