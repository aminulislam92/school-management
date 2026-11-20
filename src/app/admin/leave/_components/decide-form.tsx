"use client";

// The admin's answer to one waiting request: an optional note, then approve or decline.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DecideState } from "@/server/staff/leave-actions";
import { NOTE_MAX } from "@/server/staff/leave-schema";

export function DecideForm({ action, idPrefix }: { action: (prev: DecideState, formData: FormData) => Promise<DecideState>; idPrefix: string }) {
  const t = useTranslations("leave");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2" id={`${idPrefix}-decide`}>
      <Input name="note" maxLength={NOTE_MAX} placeholder={t("notePlaceholder")} aria-label={t("note")} className="h-8 w-48" />
      <Button type="submit" name="decision" value="approve" size="sm" disabled={pending}>
        {t("approve")}
      </Button>
      <Button type="submit" name="decision" value="decline" size="sm" variant="outline" disabled={pending}>
        {t("decline")}
      </Button>
      {state.error && (
        <span role="alert" className="w-full text-sm text-destructive">
          {t(`errors.${state.error}`)}
        </span>
      )}
    </form>
  );
}

/** Take an approved leave back, with a note; asks once more before it does. */
export function RevokeForm({ action, id, idPrefix }: { action: (prev: { error?: string; at?: number }, formData: FormData) => Promise<{ error?: string; at?: number }>; id: number; idPrefix: string }) {
  const t = useTranslations("leave");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <details className="text-sm" id={`${idPrefix}-revoke`}>
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">{t("revoke")}</summary>
      <form action={formAction} className="mt-2 flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={id} />
        <Input name="note" maxLength={NOTE_MAX} placeholder={t("notePlaceholder")} aria-label={t("note")} className="h-8 w-48" />
        <Button type="submit" size="sm" variant="destructive" disabled={pending}>
          {t("revokeConfirm")}
        </Button>
        <span className="w-full text-xs text-muted-foreground">{t("revokeHint")}</span>
        {state.error && (
          <span role="alert" className="w-full text-sm text-destructive">
            {t(`errors.${state.error}`)}
          </span>
        )}
      </form>
    </details>
  );
}
