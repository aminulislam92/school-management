"use client";

// "Make login(s)" button. After it works it shows the temporary passwords ONCE, as slips
// to print and cut out (one per student). After leaving the page they can't be shown again —
// only reset.
import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { KeyRound, Printer, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StudentLoginState } from "@/server/students/login-actions";

// Printing: only the slips, nothing of the page around them.
const PRINT_CSS = `@media print {
  body * { visibility: hidden !important; transition: none !important; }
  #login-slips, #login-slips * { visibility: visible !important; }
  #login-slips { position: absolute; left: 0; top: 0; width: 100%; }
  #login-slips .no-print { display: none !important; }
}`;

export function CreateLogins({
  action,
  label,
  school,
  loginUrl,
  nothingToDo,
}: {
  action: (prev: StudentLoginState) => Promise<StudentLoginState>;
  label: string;
  school: string;
  loginUrl: string;
  /**
   * Set when there is nobody left without a login: show this text (or nothing) instead of
   * the button. The page keeps rendering this component in the same place even then, so the
   * slips just made are not lost when the page refreshes and the logins now exist.
   */
  nothingToDo?: string | true;
}) {
  const t = useTranslations("studentLogin");
  const bn = useLocale() === "bn";
  const [state, formAction, pending] = useActionState(action, {});

  if (state.slips) {
    return (
      <div id="login-slips" className="space-y-3">
        <style>{PRINT_CSS}</style>
        <div className="no-print flex flex-wrap items-center gap-2 rounded-md border border-amber-500/50 bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <TriangleAlert className="size-4 shrink-0" />
          <span className="flex-1">{t("onceNote", { n: state.slips.length })}</span>
          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer className="size-4" />
            {t("print")}
          </Button>
        </div>
        {!!state.failed && <p className="no-print text-sm text-destructive">{t("someFailed", { n: state.failed })}</p>}
        <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
          {state.slips.map((s) => (
            <div key={s.studentId} data-slip={s.username} className="break-inside-avoid space-y-1 rounded-md border-2 border-dashed p-3 text-sm">
              <p className="font-semibold">{school}</p>
              <p>
                {bn ? s.nameBn : s.nameEn}
                {s.roll > 0 && <span className="text-muted-foreground"> · {t("roll", { n: s.roll })}</span>}
              </p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 pt-1">
                <dt className="text-muted-foreground">{t("website")}</dt>
                <dd className="font-mono text-xs break-all">{loginUrl}</dd>
                <dt className="text-muted-foreground">{t("studentId")}</dt>
                <dd className="font-mono font-semibold">{s.username}</dd>
                <dt className="text-muted-foreground">{t("password")}</dt>
                <dd className="font-mono font-semibold tracking-wider" data-password>
                  {s.tempPassword}
                </dd>
              </dl>
              <p className="pt-1 text-xs text-muted-foreground">{t("changeAtFirst")}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (nothingToDo) return nothingToDo === true ? null : <p className="text-sm text-muted-foreground">{nothingToDo}</p>;

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      <Button type="submit" size="sm" disabled={pending}>
        <KeyRound className="size-4" />
        {pending ? t("making") : label}
      </Button>
      {state.error && (
        <span role="alert" className="text-sm text-destructive">
          {t(`errors.${state.error}`)}
        </span>
      )}
    </form>
  );
}
