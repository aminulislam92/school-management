"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** A new link (the old one, and the posters with it, stop working): asked first. */
export function RenewLink({ action }: { action: () => Promise<void> }) {
  const t = useTranslations("entryOffice");
  return (
    <form action={action} onSubmit={(e) => { if (!confirm(t("renewConfirm"))) e.preventDefault(); }}>
      <Button type="submit" variant="ghost" size="sm">{t("renew")}</Button>
    </form>
  );
}
