"use client";

// T22.4: a demo school's shared logins. One click signs in as that role: the form above is
// filled and sent through the same login action (the same checks, the same session) — nothing
// skips the login. The password is shown too, for anyone who'd rather type.
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Calculator, Crown, GraduationCap, Loader2, Presentation, Users, type LucideIcon } from "lucide-react";

const ICON: Record<string, LucideIcon> = { ADMIN: Crown, TEACHER: Presentation, ACCOUNTANT: Calculator, GUARDIAN: Users, STUDENT: GraduationCap };

export function DemoLoginPicker({ logins, password }: { logins: { role: string; identifier: string }[]; password: string }) {
  const t = useTranslations("demoLogins");
  const [busy, setBusy] = useState<string | null>(null);
  // ?as=ACCOUNTANT (the manual's "try it in the demo school"): that role's button is marked
  const wanted = useSearchParams().get("as");
  const signIn = (role: string, identifier: string) => {
    const id = document.getElementById("identifier") as HTMLInputElement | null;
    const pw = document.getElementById("password") as HTMLInputElement | null;
    if (!id || !pw) return;
    id.value = identifier;
    pw.value = password;
    setBusy(role);
    id.form?.requestSubmit();
    setTimeout(() => setBusy(null), 8000); // a wrong turn (e.g. reset in progress): the buttons come back
  };
  return (
    <div id="demo-logins" className="space-y-2 rounded-md border border-dashed bg-muted/40 p-3 text-sm">
      <p className="font-medium">{t("title")}</p>
      <ul className="space-y-1.5">
        {logins.map((l) => {
          const Icon = ICON[l.role] ?? Users;
          return (
            <li key={l.role}>
              <button
                type="button"
                data-role={l.role}
                disabled={busy !== null}
                onClick={() => signIn(l.role, l.identifier)}
                className={`flex w-full items-center gap-2 rounded-md border bg-background px-3 py-2 text-left hover:bg-accent disabled:opacity-60 ${wanted === l.role ? "ring-2 ring-primary ring-offset-2" : ""}`}
              >
                {busy === l.role ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <Icon className="size-4 shrink-0" />}
                <span className="font-medium">{t(`roles.${l.role}`)}</span>
                <span className="ml-auto truncate font-mono text-xs text-muted-foreground">{l.identifier}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">{t("hint", { password })}</p>
    </div>
  );
}
