"use client";
// T1.22: on one's own profile after changing the password (?password=changed): a green line saying so.
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";

export function PasswordChangedNote() {
  const t = useTranslations("changePassword");
  if (useSearchParams().get("password") !== "changed") return null;
  return (
    <p id="password-changed" role="status" className="flex items-center gap-2 rounded-md border border-emerald-600/40 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
      <CheckCircle2 className="size-4 shrink-0" />
      {t("changed")}
    </p>
  );
}
