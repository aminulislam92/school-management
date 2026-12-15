"use client";

// SMS credits to zero: one school (on its page, with a tick) or every real school (on /super/sms,
// with a typed word). What it would do is shown first; the result after.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SmsFormState } from "@/server/super/sms-actions";

type Action = (prev: SmsFormState, formData: FormData) => Promise<SmsFormState>;
type Preview = { schools: number; credits: number; queued: number; sending: number };

function Result({ state }: { state: SmsFormState }) {
  const t = useTranslations("smsZero");
  if (!state.done || !state.detail) return null;
  const r = JSON.parse(state.detail) as { schools: number; credits: number; cancelled: number };
  return (
    <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400" id="zero-done">
      <CheckCircle2 className="size-4 shrink-0" />
      {r.schools === 0 ? t("nothing") : t("done", { schools: r.schools, credits: r.credits, cancelled: r.cancelled })}
    </p>
  );
}

function Lines({ preview, all }: { preview: Preview; all: boolean }) {
  const t = useTranslations("smsZero");
  return (
    <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground" id="zero-preview">
      {all && <li>{t("previewSchools", { n: preview.schools })}</li>}
      <li>{t("previewCredits", { n: preview.credits })}</li>
      <li>{t("previewQueued", { n: preview.queued })}</li>
      {preview.sending > 0 && <li>{t("previewSending", { n: preview.sending })}</li>}
      <li>{t("previewHistory")}</li>
    </ul>
  );
}

export function ZeroSchoolForm({ action, preview }: { action: Action; preview: Preview }) {
  const t = useTranslations("smsZero");
  const [state, formAction, pending] = useActionState(action, {});
  const empty = preview.credits === 0 && preview.queued === 0;
  return (
    <form action={formAction} className="space-y-3" id="zero-school-form">
      <Lines preview={preview} all={false} />
      <div key={state.at ?? 0} className="flex items-start gap-2">
        <input type="checkbox" id="zero-sure" name="sure" className="mt-1 size-4" disabled={empty} aria-invalid={!!state.errors?.sure} />
        <Label htmlFor="zero-sure" className="font-normal">{t("sure")}</Label>
      </div>
      {state.errors?.sure && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.errors.sure}`)}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="destructive" size="sm" disabled={pending || empty} id="zero-school-submit">
          <RotateCcw className="size-3.5" />
          {t("zeroOne")}
        </Button>
        <Result state={state} />
      </div>
    </form>
  );
}

export function ZeroAllForm({ action, preview, word }: { action: Action; preview: Preview; word: string }) {
  const t = useTranslations("smsZero");
  const [state, formAction, pending] = useActionState(action, {});
  const empty = preview.credits === 0 && preview.queued === 0;
  return (
    <form action={formAction} className="space-y-3" id="zero-all-form">
      <Lines preview={preview} all />
      <div key={state.at ?? 0} className="max-w-xs space-y-1.5">
        <Label htmlFor="zero-word">{t("typeWord", { word })}</Label>
        <Input id="zero-word" name="word" autoComplete="off" defaultValue={state.values?.word ?? ""} disabled={empty} aria-invalid={!!state.errors?.word} />
        {state.errors?.word && <p role="alert" className="text-xs text-destructive">{t("errors.word", { word })}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="destructive" size="sm" disabled={pending || empty} id="zero-all-submit">
          <RotateCcw className="size-3.5" />
          {t("zeroAll")}
        </Button>
        <Result state={state} />
      </div>
    </form>
  );
}
