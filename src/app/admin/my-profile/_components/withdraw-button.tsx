"use client";

// Take back a request the office hasn't answered yet (T11.5).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { ProfileState } from "@/server/staff/profile-actions";

export function WithdrawButton({ action }: { action: () => Promise<ProfileState> }) {
  const t = useTranslations("staffChanges");
  const [, formAction, pending] = useActionState<ProfileState>(() => action(), {});
  return (
    <form action={formAction}>
      <Button type="submit" size="sm" variant="ghost" disabled={pending} data-withdraw>{t("withdraw")}</Button>
    </form>
  );
}
