"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAINTENANCE_NOTE_MAX } from "@/server/super/maintenance-schema";
import type { CodeKind } from "@/server/super/code-rules";
import type { CodeMinutesState, FooterCreditState, MaintenanceState, PdfCreditState } from "@/server/super/platform-settings-actions";

type Action = (prev: PdfCreditState, formData: FormData) => Promise<PdfCreditState>;
type MaintenanceAction = (prev: MaintenanceState, formData: FormData) => Promise<MaintenanceState>;

/** Maintenance mode (T7.10): on/off, a note for the page and an expected end. */
export function MaintenanceForm({ action, saved }: { action: MaintenanceAction; saved: { on: boolean; note: string; until: string } }) {
  const t = useTranslations("superSettings.maintenance");
  const [state, formAction, pending] = useActionState(action, {});
  const start = state.values ?? saved;
  const [on, setOn] = useState(start.on);
  return (
    <form action={formAction} className="space-y-3" id="maintenance-form">
      <label className="flex items-start gap-2 text-sm">
        <input key={`on-${state.at ?? 0}`} type="checkbox" name="on" id="maintenance-on" defaultChecked={start.on} onChange={(e) => setOn(e.target.checked)} className="mt-0.5 size-4" />
        <span>
          <span className="font-medium">{t("on")}</span>
          <span className="block text-xs text-muted-foreground">{t("onHint")}</span>
        </span>
      </label>
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
        <div className="space-y-1.5">
          <Label htmlFor="maintenance-note">{t("note")}</Label>
          <Input key={`note-${state.at ?? 0}`} id="maintenance-note" name="note" defaultValue={start.note} maxLength={MAINTENANCE_NOTE_MAX} placeholder={t("notePlaceholder")} disabled={!on} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="maintenance-until">{t("until")}</Label>
          <Input key={`until-${state.at ?? 0}`} id="maintenance-until" name="until" type="datetime-local" defaultValue={start.until} disabled={!on} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t("untilHint")}</p>
      {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending} variant={on ? "destructive" : "default"}>
          <Save className="size-3.5" />
          {on ? t("saveOn") : t("save")}
        </Button>
        {state.done && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}

/** The PDF credit line, with a preview of how it sits at the bottom of a page. */
export function PdfCreditForm({ action, saved }: { action: Action; saved: string }) {
  const t = useTranslations("superSettings.pdfCredit");
  const [state, formAction, pending] = useActionState(action, {});
  const start = state.value ?? saved;
  const [text, setText] = useState(start);
  return (
    <form action={formAction} className="space-y-3" id="pdf-credit-form">
      <div className="space-y-1.5">
        <Label htmlFor="pdfCredit">{t("label")}</Label>
        <Input key={state.at ?? 0} id="pdfCredit" name="pdfCredit" defaultValue={start} maxLength={120} placeholder={t("placeholder")} onChange={(e) => setText(e.target.value)} aria-invalid={!!state.error} />
        <p className="text-xs text-muted-foreground">{t("empty")}</p>
        {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
      </div>
      <div className="rounded-md border bg-muted/40 p-3" aria-hidden>
        <div className="mx-auto flex h-24 max-w-xs flex-col justify-end rounded-sm border bg-white px-2 pb-1 shadow-sm">
          <div className="mb-auto mt-2 space-y-1">
            <div className="h-1.5 w-2/3 rounded bg-neutral-200" />
            <div className="h-1.5 w-1/2 rounded bg-neutral-200" />
          </div>
          <p className="truncate text-right text-[9px] text-neutral-500" id="pdf-credit-preview">{text.trim() || t("none")}</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          <Save className="size-3.5" />
          {t("save")}
        </Button>
        {state.done && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}

type CodeMinutesAction = (prev: CodeMinutesState, formData: FormData) => Promise<CodeMinutesState>;

/** How long a guardian's login code and a password reset code stay valid (T14.7), in minutes. */
export function CodeMinutesForm({ action, saved, limits }: { action: CodeMinutesAction; saved: Record<CodeKind, string>; limits: Record<CodeKind, { min: number; max: number; default: number }> }) {
  const t = useTranslations("superSettings.codes");
  const [state, formAction, pending] = useActionState(action, {});
  const start = state.values ?? saved;
  return (
    <form action={formAction} className="space-y-3" id="code-minutes-form" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["otp", "reset"] as const).map((kind) => (
          <div key={kind} className="space-y-1.5">
            <Label htmlFor={`code-${kind}`}>{t(`${kind}.label`)}</Label>
            <div className="flex items-center gap-2">
              <Input key={`${kind}-${state.at ?? 0}`} id={`code-${kind}`} name={kind} type="number" inputMode="numeric" min={limits[kind].min} max={limits[kind].max} step={1} defaultValue={start[kind]} className="w-24" aria-invalid={state.error === kind} />
              <span className="text-sm text-muted-foreground">{t("minutes")}</span>
            </div>
            <p className="text-xs text-muted-foreground">{t(`${kind}.hint`, { min: limits[kind].min, max: limits[kind].max, default: limits[kind].default })}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("note")}</p>
      {state.error && <p role="alert" className="text-xs text-destructive">{t("error", { min: limits[state.error].min, max: limits[state.error].max, what: state.error })}</p>}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          <Save className="size-3.5" />
          {t("save")}
        </Button>
        {state.done && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}

type FooterCreditAction = (prev: FooterCreditState, formData: FormData) => Promise<FooterCreditState>;
type CreditValues = { on: boolean; text: string; name: string; url: string };

/** The credit line at the bottom of every school's website: on/off, the words, the linked name, and a preview. */
export function FooterCreditForm({ action, saved }: { action: FooterCreditAction; saved: CreditValues }) {
  const t = useTranslations("superSettings.footerCredit");
  const [state, formAction, pending] = useActionState(action, {});
  const start = state.values ?? saved;
  const k = state.at ?? 0;
  const [v, setV] = useState<CreditValues>(start);
  const set = (patch: Partial<CreditValues>) => setV((x) => ({ ...x, ...patch }));
  return (
    <form action={formAction} className="space-y-3" id="footer-credit-form">
      <label className="flex items-start gap-2 text-sm">
        <input key={`on-${k}`} type="checkbox" name="on" id="footer-credit-on" defaultChecked={start.on} onChange={(e) => set({ on: e.target.checked })} className="mt-0.5 size-4" />
        <span>
          <span className="font-medium">{t("on")}</span>
          <span className="block text-xs text-muted-foreground">{t("onHint")}</span>
        </span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="fc-text">{t("text")}</Label>
          <Input key={`t-${k}`} id="fc-text" name="text" defaultValue={start.text} maxLength={80} placeholder="Designed & Developed by" onChange={(e) => set({ text: e.target.value })} aria-invalid={state.error === "text"} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fc-name">{t("name")}</Label>
          <Input key={`n-${k}`} id="fc-name" name="name" defaultValue={start.name} maxLength={60} placeholder="Diverce IT" onChange={(e) => set({ name: e.target.value })} aria-invalid={state.error === "name"} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="fc-url">{t("url")}</Label>
          <Input key={`u-${k}`} id="fc-url" name="url" type="url" inputMode="url" defaultValue={start.url} maxLength={200} placeholder="https://diverceit.com" onChange={(e) => set({ url: e.target.value })} aria-invalid={state.error === "url"} />
          <p className="text-xs text-muted-foreground">{t("urlHint")}</p>
        </div>
      </div>
      {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
      <div className="rounded-md bg-neutral-900 px-4 py-3 text-sm text-white/80" aria-hidden id="footer-credit-preview">
        {v.on && v.name.trim() ? (
          <span>
            {v.text.trim() ? `${v.text.trim()} ` : ""}
            <span className={v.url.trim() ? "font-medium text-white underline underline-offset-4" : "font-medium text-white"}>{v.name.trim()}</span>
          </span>
        ) : (
          <span className="italic text-white/50">{t("none")}</span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          <Save className="size-3.5" />
          {t("save")}
        </Button>
        {state.done && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}
