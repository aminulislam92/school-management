"use client";

// One line under a saved form saying what happened to the automatic SMS (T5.8): queued,
// not sent for lack of credits, or a problem. Nothing when SMS is off or there was nothing to send.
import { useTranslations } from "next-intl";
import { AlertTriangle, MessageSquare } from "lucide-react";
import type { AutoSms } from "@/server/sms/auto-text";

export function AutoSmsNote({ sms, kind, className }: { sms?: AutoSms; kind: "absent" | "receipt" | "result" | "admission"; className?: string }) {
  const t = useTranslations("autoSms");
  if (!sms || sms.status === "off" || sms.status === "nothing") return null;
  if (sms.status === "queued") {
    if (sms.queued === 0 && sms.noPhone === 0 && !sms.stopped) return null;
    return (
      <span role="status" data-sms="queued" className={`inline-flex items-center gap-1 text-sm text-muted-foreground ${className ?? ""}`}>
        <MessageSquare className="size-4" />
        {sms.queued > 0 && t(`queued.${kind}`, { n: sms.queued })}
        {sms.noPhone > 0 && <span className="text-amber-700 dark:text-amber-400">{t("noPhone", { n: sms.noPhone })}</span>}
        {!!sms.stopped && <span>{t("stopped", { n: sms.stopped })}</span>}
      </span>
    );
  }
  return (
    <span role="alert" data-sms={sms.status} className={`inline-flex items-center gap-1 text-sm text-amber-700 dark:text-amber-400 ${className ?? ""}`}>
      <AlertTriangle className="size-4" />
      {sms.status === "credits" ? t("credits", { needed: sms.needed, balance: sms.balance }) : t("error")}
    </span>
  );
}
