"use client";

// Voiding one wrong expense: a reason, then it stays listed with a line through it.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ExpenseVoidState } from "@/server/expenses/expense-actions";

export function VoidExpense({ id, action }: { id: number; action: (prev: ExpenseVoidState, formData: FormData) => Promise<ExpenseVoidState> }) {
  const t = useTranslations("expenses");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <details className="print:hidden" open={state.error ? true : undefined} data-void={id}>
      <summary className="cursor-pointer text-xs text-muted-foreground hover:text-destructive">{t("void")}</summary>
      <form action={formAction} className="mt-1 flex gap-1" noValidate>
        <input type="hidden" name="id" value={id} />
        <Input name="reason" placeholder={t("voidReason")} maxLength={200} className="h-7 w-40 text-xs" aria-invalid={!!state.error} />
        <Button type="submit" size="sm" variant="destructive" disabled={pending}>
          <Ban className="size-3.5" />
          {t("voidConfirm")}
        </Button>
      </form>
      {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
    </details>
  );
}
