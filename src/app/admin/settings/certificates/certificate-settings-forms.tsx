"use client";

// The certificate settings forms (T13.7): the letterhead, and one kind's prefix and sentences.
// useActionState; fields stay uncontrolled and come back (with key={state.at}) after a save.
// A sentence box starts empty (= the default wording, shown below it); "start from the default"
// copies it in to edit. The placeholders it may use are listed; a click puts one at the cursor.
import { useActionState, useRef } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CertificateSettingsState } from "@/server/certificates/certificate-settings-actions";
import { TEXT_MAX } from "@/server/certificates/certificate-text";

type Action = (prev: CertificateSettingsState, formData: FormData) => Promise<CertificateSettingsState>;

function Err({ state, k }: { state: CertificateSettingsState; k: string }) {
  const t = useTranslations("certificateSettings");
  const e = state.errors?.[k];
  if (!e) return null;
  const [code, name] = e.split(":");
  return <p role="alert" className="text-sm text-destructive" data-error={k}>{t(`errors.${code}`, { name: name ?? "", max: TEXT_MAX })}</p>;
}

export function LetterheadForm({ initial, action }: { initial: Record<string, string>; action: Action }) {
  const t = useTranslations("certificateSettings");
  const [state, formAction, pending] = useActionState(action, {});
  const v = { ...initial, ...state.values };
  const err = (k: string) => <Err state={state} k={k} />;
  return (
    <form action={formAction} className="space-y-4" noValidate id="letterhead-form">
      <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-2">
        {(["noteBn", "noteEn", "signerBn", "signerEn"] as const).map((f) => (
          <div key={f} className="space-y-1.5">
            <Label htmlFor={`lh-${f}`}>{t(`fields.${f}`)}</Label>
            <Input id={`lh-${f}`} name={f} maxLength={f.startsWith("note") ? 150 : 60} defaultValue={v[f]} placeholder={t(`placeholders.${f}`)} />
            {err(f)}
          </div>
        ))}
      </div>
      {state.ok && <p role="status" className="text-sm text-emerald-700">{t("saved")}</p>}
      <Button type="submit" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
    </form>
  );
}

type Variant = { variant: string; placeholders: string[]; label: string | null; defaults: { bn: string; en: string } };

export function KindForm({ kind, defaultPrefix, year, variants, initial, action }: { kind: string; defaultPrefix: string; year: number; variants: Variant[]; initial: Record<string, string>; action: Action }) {
  const t = useTranslations("certificateSettings");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  const v = { ...initial, ...state.values };
  const err = (k: string) => <Err state={state} k={k} />;
  const sample = `${(v.prefix || defaultPrefix).toUpperCase()}/${year}/0001`;
  return (
    <form action={formAction} className="space-y-5" noValidate id={`kind-form-${kind}`}>
      <div key={`p${state.at ?? 0}`} className="max-w-xs space-y-1.5">
        <Label htmlFor={`${kind}-prefix`}>{t("prefix")}</Label>
        <Input id={`${kind}-prefix`} name="prefix" maxLength={10} defaultValue={v.prefix} placeholder={defaultPrefix} className="font-mono uppercase" />
        <p className="text-xs text-muted-foreground">{t("prefixHint", { sample })}</p>
        {err("prefix")}
      </div>
      {variants.map((x) => (
        <fieldset key={x.variant} className="space-y-3 rounded-md border p-3">
          {x.label && <legend className="px-1 text-sm font-medium">{x.label}</legend>}
          <p className="text-xs text-muted-foreground">
            {t("placeholdersHint", { count: format.number(x.placeholders.length) })}{" "}
            {x.placeholders.map((p) => <code key={p} className="mr-1 rounded bg-muted px-1">{`{${p}}`}</code>)}
          </p>
          {(["bn", "en"] as const).map((lang) => (
            <TextBox key={`${lang}${state.at ?? 0}`} name={`${x.variant}.${lang}`} label={t(`lang.${lang}`)} defaultValue={v[`${x.variant}.${lang}`] ?? ""} fallback={x.defaults[lang]} placeholders={x.placeholders} error={err(`${x.variant}.${lang}`)} />
          ))}
        </fieldset>
      ))}
      {err("form")}
      {state.ok && <p role="status" className="text-sm text-emerald-700">{t("saved")}</p>}
      <Button type="submit" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
    </form>
  );
}

function TextBox({ name, label, defaultValue, fallback, placeholders, error }: { name: string; label: string; defaultValue: string; fallback: string; placeholders: string[]; error: React.ReactNode }) {
  const t = useTranslations("certificateSettings");
  const ref = useRef<HTMLTextAreaElement>(null);
  const put = (text: string, replace = false) => {
    const el = ref.current;
    if (!el) return;
    if (replace) el.value = text;
    else {
      const at = el.selectionStart ?? el.value.length;
      el.value = el.value.slice(0, at) + text + el.value.slice(el.selectionEnd ?? at);
      el.selectionStart = el.selectionEnd = at + text.length;
    }
    el.focus();
  };
  const id = name.replace(".", "-");
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <div className="flex flex-wrap gap-1">
          <Button type="button" size="sm" variant="ghost" onClick={() => put(fallback, true)}>{t("startFromDefault")}</Button>
          {placeholders.map((p) => (
            <Button key={p} type="button" size="sm" variant="outline" className="h-6 px-1.5 font-mono text-xs" onClick={() => put(`{${p}}`)}>{p}</Button>
          ))}
        </div>
      </div>
      <Textarea ref={ref} id={id} name={name} rows={4} maxLength={TEXT_MAX} defaultValue={defaultValue} placeholder={t("emptyIsDefault")} />
      <p className="text-xs text-muted-foreground"><span className="font-medium">{t("default")}:</span> {fallback}</p>
      {error}
    </div>
  );
}
