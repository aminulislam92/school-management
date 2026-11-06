"use client";

import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, RotateCcw, Save } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { smsParts } from "@/server/sms/parts";
import { saveTemplateAction, type TemplateState } from "@/server/sms/school-sms-actions";
import { TEMPLATE_MAX, TEMPLATE_VARS, type TemplateKey } from "@/server/sms/template-schema";

type T = { key: TemplateKey; bodyBn: string; bodyEn: string; isDefault: boolean };

export function TemplateForm({ template, goesIn }: { template: T; goesIn: "bn" | "en" }) {
  const t = useTranslations("smsTemplates");
  const [state, formAction, pending] = useActionState<TemplateState, FormData>(saveTemplateAction, {});
  const values = state.values ?? { bodyBn: template.bodyBn, bodyEn: template.bodyEn };
  const [text, setText] = useState({ bn: values.bodyBn, en: values.bodyEn });
  // a new result (saved, reset): the fields are re-created from `values`, so is the count
  const [seen, setSeen] = useState(state.at);
  if (state.at !== seen) {
    setSeen(state.at);
    setText({ bn: values.bodyBn, en: values.bodyEn });
  }
  const refs = { bn: useRef<HTMLTextAreaElement>(null), en: useRef<HTMLTextAreaElement>(null) };
  const [last, setLast] = useState<"bn" | "en">("bn");
  const err = (f: string) => {
    const e = state.errors?.[f];
    if (!e) return null;
    const i = e.indexOf(":");
    return <p className="text-xs text-destructive" role="alert">{t(`errors.${i < 0 ? e : e.slice(0, i)}`, { vars: i < 0 ? "" : e.slice(i + 1) })}</p>;
  };
  const put = (v: string) => {
    const el = refs[last].current;
    if (!el) return;
    const at = el.selectionStart ?? el.value.length;
    el.value = el.value.slice(0, at) + v + el.value.slice(el.selectionEnd ?? at);
    el.focus();
    el.selectionStart = el.selectionEnd = at + v.length;
    setText((x) => ({ ...x, [last]: el.value }));
  };
  const field = (lang: "bn" | "en") => {
    const name = lang === "bn" ? "bodyBn" : "bodyEn";
    const p = smsParts(text[lang]);
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`${template.key}-${lang}`} className="flex items-center gap-2">
          {t(lang)}
          {goesIn === lang && <Badge variant="secondary">{t("goesOut")}</Badge>}
        </Label>
        <Textarea
          ref={refs[lang]} id={`${template.key}-${lang}`} name={name} rows={3} maxLength={TEMPLATE_MAX} defaultValue={values[name]}
          onFocus={() => setLast(lang)} onChange={(e) => setText((x) => ({ ...x, [lang]: e.target.value }))} aria-invalid={!!state.errors?.[name]}
        />
        <p className="text-xs text-muted-foreground">{t("parts", { chars: [...text[lang]].length, parts: p.parts })}</p>
        {err(name)}
      </div>
    );
  };

  return (
    <Card id={`tpl-${template.key}`}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {t(`keys.${template.key}`)}
          {template.isDefault && <Badge variant="outline">{t("builtIn")}</Badge>}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{t(`hints.${template.key}`)}</p>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-3">
          <input type="hidden" name="key" value={template.key} />
          <div key={state.at ?? 0} className="space-y-3">
            {field("bn")}
            {field("en")}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATE_VARS[template.key].map((v) => (
              <button key={v} type="button" className="rounded-full border px-2 py-0.5 font-mono text-xs hover:bg-muted" onClick={() => put(`{${v}}`)} title={t(`vars.${v}`)}>{`{${v}}`}</button>
            ))}
          </div>
          {err("form")}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" name="intent" value="save" size="sm" disabled={pending}><Save className="size-3.5" />{t("save")}</Button>
            {!template.isDefault && <Button type="submit" name="intent" value="reset" size="sm" variant="ghost" disabled={pending}><RotateCcw className="size-3.5" />{t("reset")}</Button>}
            {state.done && (
              <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="size-4" />{t(`done.${state.done}`)}
              </span>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
