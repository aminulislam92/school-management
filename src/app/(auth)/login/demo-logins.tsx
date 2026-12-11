"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** T22.4: a demo school's shared logins; a click puts one into the form above. */
export function DemoLoginPicker({ logins, password }: { logins: { role: string; identifier: string }[]; password: string }) {
  const t = useTranslations("demoLogins");
  const fill = (identifier: string) => {
    const id = document.getElementById("identifier") as HTMLInputElement | null;
    const pw = document.getElementById("password") as HTMLInputElement | null;
    if (id) id.value = identifier;
    if (pw) pw.value = password;
    pw?.focus();
  };
  return (
    <div id="demo-logins" className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/40">
      <p className="font-medium">{t("title")}</p>
      <p className="text-xs text-muted-foreground">{t("hint", { password })}</p>
      <ul className="space-y-1.5">
        {logins.map((l) => (
          <li key={l.role} className="flex items-center justify-between gap-2">
            <span>
              {t(`roles.${l.role}`)} <span className="font-mono text-xs text-muted-foreground">{l.identifier}</span>
            </span>
            <Button type="button" size="sm" variant="outline" onClick={() => fill(l.identifier)} data-role={l.role}>
              {t("use")}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
