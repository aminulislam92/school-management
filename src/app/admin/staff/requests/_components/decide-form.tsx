"use client";

// Approve, or decline with a reason, one profile change request (T11.5).
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ProfileState } from "@/server/staff/profile-actions";

export function DecideForm({ action }: { action: (p: ProfileState, f: FormData) => Promise<ProfileState> }) {
  const t = useTranslations("staffChanges");
  const te = useTranslations("staffProfile.errors");
  const [state, formAction, pending] = useActionState(action, {});
  const [declining, setDeclining] = useState(false);
  const err = state.errors?.note ?? state.errors?.form ?? Object.values(state.errors ?? {})[0]; // phoneTaken … too
  return (
    <form action={formAction} className="space-y-2" data-decide>
      {declining && (
        <Input key={state.at ?? 0} name="note" defaultValue={state.values?.note ?? ""} maxLength={300} placeholder={t("reasonHint")} aria-label={t("reason")} aria-invalid={!!state.errors?.note} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {declining ? (
          <>
            <Button type="submit" name="decision" value="decline" size="sm" variant="destructive" disabled={pending}><X className="size-4" />{t("decline")}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDeclining(false)}>{t("cancel")}</Button>
          </>
        ) : (
          <>
            <Button type="submit" name="decision" value="approve" size="sm" disabled={pending} data-approve><Check className="size-4" />{t("approve")}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setDeclining(true)} data-decline>{t("decline")}…</Button>
          </>
        )}
        {err && <span role="alert" className="text-xs text-destructive">{te(err)}</span>}
      </div>
    </form>
  );
}
