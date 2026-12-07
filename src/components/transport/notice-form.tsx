"use client";

// A message to a route's families (T17.4): the text, the whole route or one stop, SMS too (only for
// those who may send SMS). After sending: how many were told, the SMS queued or why not.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { NoticeState } from "@/server/transport/transport-actions";
import { NOTICE_MAX } from "@/server/transport/transport-schema";

export function RouteNoticeForm({ action, stops, canSms }: { action: (p: NoticeState, f: FormData) => Promise<NoticeState>; stops: { id: number; name: string }[]; canSms: boolean }) {
  const t = useTranslations("transport.notice");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? {};
  const k = state.at ?? 0;
  const sms = state.sms;
  return (
    <form action={formAction} className="space-y-3" id="route-notice">
      <div className="space-y-1.5">
        <Label htmlFor="rn-body">{t("body")}</Label>
        <Textarea key={`b-${k}`} id="rn-body" name="body" rows={3} maxLength={NOTICE_MAX} defaultValue={v.body ?? ""} placeholder={t("placeholder")} aria-invalid={state.error === "body"} />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <select key={`s-${k}`} name="stopId" defaultValue={v.stopId ?? ""} className="h-9 rounded-md border bg-transparent px-2 text-sm" aria-label={t("who")}>
          <option value="">{t("allStops")}</option>
          {stops.map((s) => <option key={s.id} value={s.id}>{t("oneStop", { stop: s.name })}</option>)}
        </select>
        {canSms && (
          <label key={`m-${k}`} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="sms" defaultChecked={v.sms === "on"} className="size-4" />
            {t("sms")}
          </label>
        )}
        <Button type="submit" disabled={pending}><Send className="size-4" />{t("send")}</Button>
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{t.has(`errors.${state.error}`) ? t(`errors.${state.error}`) : state.error}</p>}
      {state.told !== undefined && (
        <div role="status" className="space-y-1 text-sm">
          <p className="text-emerald-700 dark:text-emerald-400">{t("told", { n: state.told })}</p>
          {sms && "queued" in sms && <p className="text-emerald-700 dark:text-emerald-400">{t("smsQueued", { n: sms.queued, credits: sms.credits })}</p>}
          {sms && "error" in sms && <p className="text-amber-700 dark:text-amber-400">{sms.error === "credits" ? t("smsCredits", { needed: sms.needed ?? 0, balance: sms.balance ?? 0 }) : t(`smsErrors.${sms.error}`)}</p>}
        </div>
      )}
    </form>
  );
}
