"use client";

// Publish / schedule / take back a result (ADMIN, US-7.5, T4.9a). Publishing asks for a tick
// first: once published, students and guardians see it. "At a set time" keeps it hidden until
// then (Bangladesh time). Taking it back, or cancelling a schedule, needs a reason (AuditLog).
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarClock, Megaphone, MessageSquare, Undo2 } from "lucide-react";
import { AutoSmsNote } from "@/components/auto-sms-note";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ReviewState } from "@/server/results/review-actions";

type Action = (prev: ReviewState, formData: FormData) => Promise<ReviewState>;

export function PublishForm({ action, failed, missing, defaultAt }: { action: Action; failed: number; missing: boolean; defaultAt: string }) {
  const t = useTranslations("resultReview");
  const [state, formAction, pending] = useActionState(action, {});
  const [when, setWhen] = useState(state.values?.when ?? "now");
  return (
    <form action={formAction} className="space-y-3" id="publish-form">
      <div key={state.at ?? 0} className="space-y-3">
        <fieldset className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <legend className="sr-only">{t("when")}</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="when" value="now" defaultChecked={(state.values?.when ?? "now") === "now"} onChange={() => setWhen("now")} className="size-4 accent-primary" id="when-now" />
            {t("whenNow")}
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="when" value="later" defaultChecked={state.values?.when === "later"} onChange={() => setWhen("later")} className="size-4 accent-primary" id="when-later" />
            {t("whenLater")}
          </label>
        </fieldset>
        <div className={when === "later" ? "space-y-1" : "hidden"}>
          <Label htmlFor="publish-at">{t("publishAt")}</Label>
          <Input type="datetime-local" id="publish-at" name="at" defaultValue={state.values?.at || defaultAt} className="w-56" aria-invalid={["time", "past", "tooFar"].includes(state.error ?? "")} />
          <p className="text-xs text-muted-foreground">{t("publishAtHint")}</p>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="sure" required className="mt-0.5 size-4 accent-primary" id="publish-sure" />
          <span>{t("publishSure", { failed })}</span>
        </label>
      </div>
      {missing && <p className="text-sm text-amber-700 dark:text-amber-400" id="publish-missing">{t("publishMissing")}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="publish-submit">
          {when === "later" ? <CalendarClock className="size-4" /> : <Megaphone className="size-4" />}
          {pending ? t("publishing") : when === "later" ? t("schedule") : t("publish")}
        </Button>
        {state.error && (
          <span role="alert" className="text-sm text-destructive" id="publish-error">
            {t(`errors.${state.error}`)}
          </span>
        )}
      </div>
    </form>
  );
}

export function RescheduleForm({ action, current }: { action: Action; current: string }) {
  const t = useTranslations("resultReview");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2" id="reschedule-form" noValidate>
      <div key={state.at ?? 0} className="space-y-1">
        <Label htmlFor="reschedule-at">{t("newTime")}</Label>
        <Input type="datetime-local" id="reschedule-at" name="at" defaultValue={state.values?.at || current} className="w-56" aria-invalid={!!state.error} />
      </div>
      <Button type="submit" variant="outline" disabled={pending} id="reschedule-submit">
        <CalendarClock className="size-4" />
        {t("reschedule")}
      </Button>
      {state.error && (
        <span role="alert" className="text-sm text-destructive" id="reschedule-error">
          {t(`errors.${state.error}`)}
        </span>
      )}
      {state.done && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="reschedule-done">{t("rescheduled")}</span>}
    </form>
  );
}

export function UnpublishForm({ action, scheduled }: { action: Action; scheduled: boolean }) {
  const t = useTranslations("resultReview");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <details className="rounded-md border border-destructive/40 p-4" id="unpublish-box" open={state.error ? true : undefined}>
      <summary className="cursor-pointer text-sm font-medium text-destructive">{scheduled ? t("unscheduleOpen") : t("unpublishOpen")}</summary>
      <form action={formAction} className="mt-3 space-y-3" id="unpublish-form" noValidate>
        <p className="text-sm text-muted-foreground">{scheduled ? t("unscheduleHint") : t("unpublishHint")}</p>
        <div key={state.at ?? 0} className="space-y-2">
          <Label htmlFor="u-reason">{t("reason")}</Label>
          <Textarea id="u-reason" name="reason" rows={2} maxLength={200} defaultValue={state.values?.reason ?? ""} aria-invalid={state.error === "reason"} />
        </div>
        {state.error && (
          <p role="alert" className="text-sm text-destructive" id="unpublish-error">
            {t(`errors.${state.error}`)}
          </p>
        )}
        <Button type="submit" variant="destructive" disabled={pending} id="unpublish-submit">
          <Undo2 className="size-4" />
          {pending ? t("unpublishing") : scheduled ? t("unschedule") : t("unpublish")}
        </Button>
      </form>
    </details>
  );
}

/** "Send to the rest": the result SMS for whoever hasn't had one yet (never twice). */
export function ResultSmsForm({ action }: { action: (prev: ReviewState) => Promise<ReviewState> }) {
  const t = useTranslations("autoSms");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3" id="result-sms-form">
      <Button type="submit" size="sm" variant="outline" disabled={pending} id="result-sms-send">
        <MessageSquare className="size-3.5" />
        {pending ? t("resending") : t("resend")}
      </Button>
      {state.done && (state.sms?.status === "nothing" ? <span role="status" className="text-sm text-muted-foreground">{t("resendNone")}</span> : <AutoSmsNote sms={state.sms} kind="result" />)}
      <p className="basis-full text-xs text-muted-foreground">{t("resendHint")}</p>
    </form>
  );
}

/**
 * On the website's result search (/results) or not. `searchOn`: the school's search is turned on
 * (website settings) — while it is off, the box still saves, and a note says nothing shows yet.
 * `lookups`: how many times a result of this batch was found there.
 */
export function WebsiteForm({ action, onWebsite, searchOn, lookups }: { action: Action; onWebsite: boolean; searchOn: boolean; lookups: number }) {
  const t = useTranslations("resultReview.website");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2 border-t pt-3" id="website-form">
      <label key={state.at ?? 0} className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="onWebsite" defaultChecked={onWebsite} className="mt-0.5 size-4 accent-primary" id="on-website" />
        <span>
          <span className="block font-medium">{t("label")}</span>
          <span className="block text-xs text-muted-foreground">{searchOn ? t("hint") : t("searchOff")}</span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>{t("save")}</Button>
        {state.done && <span className="text-sm text-emerald-700" role="status">{t("saved")}</span>}
        {searchOn && <span className="text-xs text-muted-foreground" id="web-lookups">{t("lookups", { n: lookups })}</span>}
      </div>
    </form>
  );
}
