"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Lock, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/button";

/** ADMIN: lock or unlock the exam's marks. */
export function LockButton({ action, locked }: { action: () => Promise<{ error?: string; at?: number }>; locked: boolean }) {
  const t = useTranslations("marks");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} id="lock-form" className="flex items-center gap-2">
      <Button type="submit" size="sm" variant={locked ? "outline" : "secondary"} disabled={pending}>
        {locked ? <LockOpen className="size-3.5" /> : <Lock className="size-3.5" />}
        {locked ? t("unlock") : t("lock")}
      </Button>
      {state.error && <span className="text-xs text-destructive">{t(`errors.${state.error}`)}</span>}
    </form>
  );
}
