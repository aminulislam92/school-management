"use client";

// "Enter as the school" (T6.17): asks the server for the one-time address and opens the school's
// panel in a new tab (this tab keeps the super admin's panel).
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StartImpersonationState } from "@/server/super/impersonate-actions";

export function EnterSchoolButton({ action, schoolId }: { action: (schoolId: number) => Promise<StartImpersonationState>; schoolId: number }) {
  const t = useTranslations("impersonation");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        disabled={pending}
        id="enter-school"
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await action(schoolId);
            if (r.url) window.open(r.url, "_blank", "noopener");
            else setError(r.error ?? "notFound");
          })
        }
      >
        <LogIn className="size-4" />
        {t("enter")}
      </Button>
      {error && <span role="alert" className="text-sm text-destructive">{t(`errors.${error}`)}</span>}
    </span>
  );
}
