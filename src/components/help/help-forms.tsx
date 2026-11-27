"use client";

// Help request forms (T6.16): a new request (school admin), and an answer — the school's, or the
// super admin's with the status. Uncontrolled fields keyed by the save; values come back on a refusal.
import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { HelpFormState, ReplyState } from "@/server/help/help-actions";
import { BODY_MAX, HELP_CATEGORIES, HELP_STATUSES, REPLY_MAX, SUBJECT_MAX } from "@/server/help/help-schema";

export function HelpRequestForm({ action }: { action: (p: HelpFormState, f: FormData) => Promise<HelpFormState> }) {
  const t = useTranslations("help");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? { category: "OTHER", subject: "", body: "", contactPhone: "" };
  const k = state.at ?? 0;
  return (
    <form action={formAction} className="space-y-3" id="help-form" noValidate>
      <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor="help-category">{t("category")}</Label>
          <select key={`c-${k}`} id="help-category" name="category" defaultValue={v.category} className="h-9 w-full rounded-md border bg-transparent px-2 text-sm">
            {HELP_CATEGORIES.map((c) => (
              <option key={c} value={c}>{t(`categories.${c}`)}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="help-subject">{t("subject")}</Label>
          <Input key={`s-${k}`} id="help-subject" name="subject" defaultValue={v.subject} maxLength={SUBJECT_MAX} aria-invalid={state.error === "subject"} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="help-body">{t("body")}</Label>
        <Textarea key={`b-${k}`} id="help-body" name="body" defaultValue={v.body} rows={6} maxLength={BODY_MAX} placeholder={t("bodyHint")} aria-invalid={state.error === "body"} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="help-phone">{t("phone")}</Label>
        <Input key={`p-${k}`} id="help-phone" name="contactPhone" type="tel" defaultValue={v.contactPhone} maxLength={20} className="max-w-xs" />
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.created && (
        <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400" id="help-created">
          <CheckCircle2 className="size-4" />
          {t("created", { number: state.created.number })}{" "}
          <Link href={`/admin/help/${state.created.id}`} className="underline">{t("open")}</Link>
        </p>
      )}
      <Button type="submit" size="sm" disabled={pending}>
        <Send className="size-3.5" />
        {t("send")}
      </Button>
    </form>
  );
}

export function ReplyForm({ action, id, status }: { action: (p: ReplyState, f: FormData) => Promise<ReplyState>; id: number; status?: string }) {
  const t = useTranslations("help");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" id="help-reply-form" noValidate>
      <input type="hidden" name="id" value={id} />
      <Textarea key={`r-${state.at ?? 0}`} name="body" rows={4} maxLength={REPLY_MAX} aria-label={t("reply")} placeholder={t("replyHint")} />
      <div className="flex flex-wrap items-center gap-3">
        {status && (
          <label className="inline-flex items-center gap-2 text-sm">
            {t("status")}
            <select key={`st-${state.at ?? 0}`} name="status" defaultValue={status} className="h-8 rounded-md border bg-transparent px-2 text-sm">
              {HELP_STATUSES.map((s) => (
                <option key={s} value={s}>{t(`statuses.${s}`)}</option>
              ))}
            </select>
          </label>
        )}
        <Button type="submit" size="sm" disabled={pending}>
          <Send className="size-3.5" />
          {status ? t("answerSave") : t("replySend")}
        </Button>
        {state.done && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("saved")}</span>}
        {state.error && <span role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</span>}
      </div>
    </form>
  );
}
