"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { NoticeState } from "@/server/notices/notice-actions";
import { AUDIENCES, BODY_MAX, TITLE_MAX } from "@/server/notices/notice-schema";

const select = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
type Target = { id: number; name: string; sections: { id: number; name: string }[] };
type Initial = { title: string; body: string; audience: string; classId: string; sectionId: string; onWebsite: string };

export function NoticeForm({ action, targets, initial }: { action: (prev: NoticeState, f: FormData) => Promise<NoticeState>; targets: Target[]; initial: Initial }) {
  const t = useTranslations("notices");
  const [state, formAction, pending] = useActionState(action, {});
  const v = (state.values as Initial | undefined) ?? initial;
  const [audience, setAudience] = useState(v.audience || "ALL");
  const err = (f: string) => state.errors?.[f] && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors[f]}`)}</p>;
  return (
    <form action={formAction} className="space-y-4" id="notice-form">
      <div key={state.at ?? 0} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="title">{t("titleField")}</Label>
          <Input id="title" name="title" maxLength={TITLE_MAX} defaultValue={v.title} aria-invalid={!!state.errors?.title} />
          {err("title")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="body">{t("bodyField")}</Label>
          <Textarea id="body" name="body" rows={8} maxLength={BODY_MAX} defaultValue={v.body} aria-invalid={!!state.errors?.body} />
          {err("body")}
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("audience")}</legend>
          <div className="flex flex-wrap gap-2">
            {AUDIENCES.map((a) => (
              <label key={a} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
                <input type="radio" name="audience" value={a} defaultChecked={(v.audience || "ALL") === a} onChange={() => setAudience(a)} className="size-4 accent-primary" />
                {t(`audiences.${a}`)}
              </label>
            ))}
          </div>
          {err("audience")}
        </fieldset>
        {audience === "CLASS" && (
          <div className="space-y-1.5">
            <Label htmlFor="classId">{t("class")}</Label>
            <select id="classId" name="classId" defaultValue={v.classId} className={select} aria-invalid={!!state.errors?.classId}>
              <option value="">{t("pick")}</option>
              {targets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {err("classId")}
          </div>
        )}
        {audience === "SECTION" && (
          <div className="space-y-1.5">
            <Label htmlFor="sectionId">{t("section")}</Label>
            <select id="sectionId" name="sectionId" defaultValue={v.sectionId} className={select} aria-invalid={!!state.errors?.sectionId}>
              <option value="">{t("pick")}</option>
              {targets.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {c.sections.map((s) => <option key={s.id} value={s.id}>{c.name} — {s.name}</option>)}
                </optgroup>
              ))}
            </select>
            {err("sectionId")}
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t(`audienceHints.${audience}`)}</p>
        {audience === "ALL" && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="onWebsite" id="onWebsite" defaultChecked={v.onWebsite === "on"} className="mt-0.5 size-4 accent-primary" />
            <span>
              {t("onWebsite")}
              <span className="block text-xs text-muted-foreground">{t("onWebsiteHint")}</span>
            </span>
          </label>
        )}
      </div>
      {err("form")}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} id="notice-save"><Save className="size-4" />{pending ? t("saving") : t("save")}</Button>
        {state.done && <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("saved")}</span>}
      </div>
    </form>
  );
}
