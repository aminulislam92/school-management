"use client";

// T21.4: the amount above which an expense waits for the head's approval (empty: never).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveApprovalLimitAction, type LimitFormState } from "@/server/finance/heads-actions";

export function ApprovalLimitForm({ current }: { current: string | null }) {
  const t = useTranslations("financeHeads.limit");
  const [state, action, pending] = useActionState(saveApprovalLimitAction, { at: 0 } as LimitFormState);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2" id="approval-limit" key={state.at}>
      <div className="space-y-1">
        <label htmlFor="limit" className="block text-sm font-medium">{t("label")}</label>
        <Input id="limit" name="limit" inputMode="decimal" defaultValue={state.value ?? (current ? String(Number(current)) : "")} placeholder={t("none")} className="w-40 text-right" aria-invalid={!!state.error} />
      </div>
      <Button type="submit" size="sm" disabled={pending}>{state.saved && !pending ? t("saved") : t("save")}</Button>
      <p className="w-full text-xs text-muted-foreground">{t("hint")}</p>
      {state.error && <p role="alert" className="w-full text-xs text-destructive">{t("error")}</p>}
    </form>
  );
}
