"use client";

// Step 2 of making invoices: the admin has seen the preview and confirms. The server plans
// again from the database, so a number on the screen can never be wrong in the database.
import { useActionState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GenerateState } from "@/server/fees/fee-setup-actions";

/**
 * `nothing`: there is nothing (left) to make — show that text instead of the button. This stays
 * mounted in the same place either way, so "N invoices made" survives the page refreshing
 * (after which the preview finds nothing new).
 */
export function ConfirmGenerate({ action, label, nothing }: { action: (prev: GenerateState) => Promise<GenerateState>; label: string; nothing?: string }) {
  const t = useTranslations("invoiceGenerate");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3" id="confirm-generate">
      {state.made === undefined && nothing && (
        <p id="nothing" className="text-sm">
          {nothing}
        </p>
      )}
      {state.made === undefined && !nothing && (
        <Button type="submit" disabled={pending}>
          <FilePlus2 className="size-4" />
          {pending ? t("making") : label}
        </Button>
      )}
      {state.made !== undefined && (
        <p role="status" className="inline-flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
          {t("made", { n: state.made, total: format.number(Number(state.total ?? 0)) })}
        </p>
      )}
      {state.error && (
        <span role="alert" className="text-sm text-destructive">
          {t(`errors.${state.error}`)}
        </span>
      )}
    </form>
  );
}
