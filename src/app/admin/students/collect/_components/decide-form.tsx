"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CollectState } from "@/server/students/entry-office-actions";
import { NOTE_MAX } from "@/server/students/entry-schema";

/** Send an entry back or turn it away, with the reason the family will read; or take a turned-away one back. */
export function DecideForm({ status, action }: { status: string; action: (prev: CollectState, f: FormData) => Promise<CollectState> }) {
  const t = useTranslations("entryOffice");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2 rounded-md border p-4" id="decide-form">
      {status === "REJECTED" ? <Button type="submit" name="to" value="PENDING" variant="outline" disabled={pending}>{t("reopen")}</Button> : (
        <>
          <label htmlFor="note" className="text-sm font-medium">{t("noteLabel")}</label>
          <Input key={state.at ?? 0} id="note" name="note" maxLength={NOTE_MAX} placeholder={t("notePlaceholder")} />
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="submit" name="to" value="RETURNED" variant="outline" disabled={pending}>{t("sendBack")}</Button>
            <Button type="submit" name="to" value="REJECTED" variant="ghost" className="text-destructive" disabled={pending}>{t("reject")}</Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("noSms")}</p>
        </>
      )}
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
    </form>
  );
}
