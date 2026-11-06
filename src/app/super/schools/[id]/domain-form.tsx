"use client";

// The school's own domain (T6.5): save / remove it, the DNS steps, and a "check DNS" button.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, CircleAlert, CircleDashed, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { customDomainAction, type DomainState } from "@/server/super/custom-domain-actions";

const ICON = { ok: CheckCircle2, wrong: CircleAlert, missing: CircleDashed, error: CircleAlert } as const;
const TONE = { ok: "text-emerald-700 dark:text-emerald-400", wrong: "text-destructive", missing: "text-muted-foreground", error: "text-amber-700 dark:text-amber-400" } as const;

export function DomainForm({ schoolId, current, target }: { schoolId: number; current: string | null; target: string }) {
  const t = useTranslations("customDomain");
  const [state, formAction, pending] = useActionState<DomainState, FormData>(customDomainAction.bind(null, schoolId), {});
  const value = state.error ? (state.value ?? "") : (current ?? "");

  return (
    <form action={formAction} className="space-y-4" id="domain-form">
      <div className="space-y-1.5">
        <Label htmlFor="domain">{t("label")}</Label>
        <div className="flex gap-2">
          <Input key={state.at ?? 0} id="domain" name="domain" defaultValue={value} placeholder="abcschool.edu.bd" maxLength={300} autoComplete="off" spellCheck={false} aria-invalid={!!state.error && state.error !== "nothing"} />
          <Button type="submit" name="intent" value="save" disabled={pending}>{t("save")}</Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("hint")}</p>
        {state.error && <p role="alert" className="text-sm text-destructive" id="domain-error">{t(`errors.${state.error}`)}</p>}
        {state.saved && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="domain-saved">{t(`saved.${state.saved}`)}</p>}
      </div>

      {current && (
        <div className="space-y-3 rounded-md border p-3 text-sm">
          <p className="font-medium">{t("stepsTitle")}</p>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>
              {t("step1")}
              <table className="mt-1 w-full text-xs [&_td]:py-0.5 [&_td]:pr-3 [&_td]:align-top [&_th]:pr-3">
                <thead><tr className="text-left text-muted-foreground"><th className="font-normal">{t("type")}</th><th className="font-normal">{t("name")}</th><th className="font-normal">{t("value")}</th></tr></thead>
                <tbody className="font-mono">
                  <tr><td>CNAME</td><td>www</td><td className="break-all">{target}</td></tr>
                  <tr><td>CNAME</td><td>@ ({current})</td><td className="break-all">{target}</td></tr>
                </tbody>
              </table>
              <span className="mt-1 block text-xs text-muted-foreground">{t("apexNote")}</span>
            </li>
            <li>{t("step2", { domain: current })}</li>
            <li>{t("step3")}</li>
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" name="intent" value="check" variant="outline" size="sm" disabled={pending} id="domain-check"><Search className="size-4" />{t("check")}</Button>
            <Button type="submit" name="intent" value="remove" variant="ghost" size="sm" disabled={pending} id="domain-remove">{t("remove")}</Button>
          </div>
          {state.dns && (
            <ul className="space-y-1" id="domain-dns">
              {state.dns.map((d) => {
                const Icon = ICON[d.status];
                return (
                  <li key={d.host} className={`flex items-start gap-1.5 ${TONE[d.status]}`} data-status={d.status}>
                    <Icon className="mt-0.5 size-4 shrink-0" />
                    <span>
                      <span className="font-mono">{d.host}</span>: {t(`dns.${d.status}`)}
                      {d.found.length > 0 && d.status !== "ok" && <span className="block font-mono text-xs text-muted-foreground">{t("found", { what: d.found.join(", ") })}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}
