"use client";

// The home page's words and colour (T6.8). Pictures are uploaded separately (ImageUpload).
import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SITE_THEME_KEYS, SITE_THEMES } from "@/lib/site-themes";
import { saveWebsiteAction, type WebsiteFormState } from "@/server/school/website-actions";

export type WebsiteInitial = { theme: string; tagline: string; about: string; foundedYear: string; headName: string; headTitle: string; headMessage: string; chairName: string; chairTitle: string; chairMessage: string; officeHours: string; mapQuery: string; facebookUrl: string; youtubeUrl: string; showTeachers: string; showStats: string };

export function WebsiteForm({ initial }: { initial: WebsiteInitial }) {
  const t = useTranslations("websiteSettings");
  const [state, formAction, pending] = useActionState<WebsiteFormState, FormData>(saveWebsiteAction, {});
  const v = (state.values as WebsiteInitial | undefined) ?? initial;
  const err = (f: string) => state.errors?.[f] && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors[f]}`)}</p>;
  return (
    <form action={formAction} className="space-y-6" id="website-form">
      <div key={state.at ?? 0} className="space-y-6">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("theme")}</legend>
          <div className="flex flex-wrap gap-2">
            {SITE_THEME_KEYS.map((k) => (
              <label key={k} className="flex cursor-pointer items-center gap-2 rounded-md border p-2 pr-3 text-sm has-checked:border-foreground has-checked:ring-2 has-checked:ring-foreground/20 has-focus-visible:outline-2 has-focus-visible:outline-ring">
                <input type="radio" name="theme" value={k} defaultChecked={(v.theme || "green") === k} className="sr-only" />
                <span className="size-6 rounded-sm" style={{ background: SITE_THEMES[k].main }} aria-hidden />
                {t(`themes.${k}`)}
              </label>
            ))}
          </div>
          {err("theme")}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <div className="space-y-1.5">
            <Label htmlFor="tagline">{t("tagline")}</Label>
            <Input id="tagline" name="tagline" maxLength={120} defaultValue={v.tagline} placeholder={t("taglinePh")} />
            {err("tagline")}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="foundedYear">{t("foundedYear")}</Label>
            <Input id="foundedYear" name="foundedYear" inputMode="numeric" maxLength={4} defaultValue={v.foundedYear} placeholder="১৯৭২" aria-invalid={!!state.errors?.foundedYear} />
            {err("foundedYear")}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="about">{t("about")}</Label>
          <Textarea id="about" name="about" rows={7} maxLength={3000} defaultValue={v.about} placeholder={t("aboutPh")} />
          <p className="text-xs text-muted-foreground">{t("paragraphs")}</p>
          {err("about")}
        </div>

        <div className="space-y-3 rounded-md border p-4">
          <p className="text-sm font-medium">{t("headSection")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="headName">{t("headName")}</Label>
              <Input id="headName" name="headName" maxLength={80} defaultValue={v.headName} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="headTitle">{t("headTitle")}</Label>
              <Input id="headTitle" name="headTitle" maxLength={60} defaultValue={v.headTitle} placeholder={t("headTitlePh")} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="headMessage">{t("headMessage")}</Label>
            <Textarea id="headMessage" name="headMessage" rows={6} maxLength={1500} defaultValue={v.headMessage} />
            <p className="text-xs text-muted-foreground">{t("headHint")}</p>
            {err("headMessage")}
          </div>
        </div>

        <div className="space-y-3 rounded-md border p-4">
          <p className="text-sm font-medium">{t("chairSection")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="chairName">{t("headName")}</Label>
              <Input id="chairName" name="chairName" maxLength={80} defaultValue={v.chairName} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="chairTitle">{t("headTitle")}</Label>
              <Input id="chairTitle" name="chairTitle" maxLength={60} defaultValue={v.chairTitle} placeholder={t("chairTitlePh")} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="chairMessage">{t("headMessage")}</Label>
            <Textarea id="chairMessage" name="chairMessage" rows={6} maxLength={1500} defaultValue={v.chairMessage} />
            <p className="text-xs text-muted-foreground">{t("headHint")}</p>
            {err("chairMessage")}
          </div>
        </div>

        <div className="space-y-3 rounded-md border p-4" id="website-footer">
          <div>
            <p className="text-sm font-medium">{t("footerSection")}</p>
            <p className="text-xs text-muted-foreground">{t("footerHint")}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="officeHours">{t("officeHours")}</Label>
            <Input id="officeHours" name="officeHours" maxLength={80} defaultValue={v.officeHours} placeholder={t("officeHoursPh")} />
            {err("officeHours")}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mapQuery">{t("mapQuery")}</Label>
            <Input id="mapQuery" name="mapQuery" maxLength={600} defaultValue={v.mapQuery} placeholder={t("mapQueryPh")} aria-invalid={!!state.errors?.mapQuery} />
            <p className="text-xs text-muted-foreground">{t("mapQueryHint")}</p>
            {err("mapQuery")}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="facebookUrl">{t("facebookUrl")}</Label>
              <Input id="facebookUrl" name="facebookUrl" inputMode="url" maxLength={200} defaultValue={v.facebookUrl} placeholder="https://facebook.com/…" aria-invalid={!!state.errors?.facebookUrl} />
              {err("facebookUrl")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="youtubeUrl">{t("youtubeUrl")}</Label>
              <Input id="youtubeUrl" name="youtubeUrl" inputMode="url" maxLength={200} defaultValue={v.youtubeUrl} placeholder="https://youtube.com/@…" aria-invalid={!!state.errors?.youtubeUrl} />
              {err("youtubeUrl")}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="showStats" defaultChecked={v.showStats === "on"} className="mt-0.5 size-4 accent-primary" />
            <span>{t("showStats")}</span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="showTeachers" defaultChecked={v.showTeachers === "on"} className="mt-0.5 size-4 accent-primary" />
            <span>
              {t("showTeachers")}
              <span className="block text-xs text-muted-foreground">
                {t("showTeachersHint")}{" "}
                <Link href="/admin/settings/website/people" className="font-medium text-foreground underline underline-offset-4" id="people-photos-link">{t("showTeachersLink")}</Link>
              </span>
            </span>
          </label>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="website-save"><Save className="size-4" />{pending ? t("saving") : t("save")}</Button>
        {state.saved && <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("saved")}</span>}
        <a href="/" target="_blank" className="text-sm underline underline-offset-4" id="website-open">{t("open")}</a>
      </div>
    </form>
  );
}
