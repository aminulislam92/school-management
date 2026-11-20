"use client";

// T8.8: the marks split an irregular board candidate's school exam uses for a subject the class no
// longer has (old curriculum). Empty pass = 33%; everything empty = not set.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { OldSplitState } from "@/server/academic/subject-actions";

const PARTS = ["written", "mcq", "practical"] as const;

export function OldSplitForm({ action, initial }: { action: (prev: OldSplitState, f: FormData) => Promise<OldSplitState>; initial: Record<string, string> }) {
  const t = useTranslations("subjectsPage.oldSplit");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.error ? (state.values ?? {}) : initial;
  return (
    <form action={formAction} className="space-y-3" id="old-split-form">
      <div key={state.at ?? 0} className="space-y-2">
        <div className="grid grid-cols-[1fr_5rem_5rem] items-center gap-2 text-xs text-muted-foreground">
          <span />
          <span>{t("full")}</span>
          <span>{t("pass")}</span>
        </div>
        {PARTS.map((p) => (
          <div key={p} className="grid grid-cols-[1fr_5rem_5rem] items-center gap-2">
            <label htmlFor={`os-${p}`} className="text-sm">{t(`parts.${p}`)}</label>
            <Input id={`os-${p}`} name={`${p}Full`} inputMode="numeric" defaultValue={v[`${p}Full`] ?? ""} placeholder="0" />
            <Input name={`${p}Pass`} inputMode="numeric" defaultValue={v[`${p}Pass`] ?? ""} placeholder="৩৩%" aria-label={`${t(`parts.${p}`)} ${t("pass")}`} />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>{t("save")}</Button>
        {state.saved && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("saved")}
          </span>
        )}
        {state.error && <span role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</span>}
      </div>
    </form>
  );
}
