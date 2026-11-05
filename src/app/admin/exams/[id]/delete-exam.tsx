"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DeleteState } from "@/server/exams/exam-actions";

/** Only shown while the exam has no marks. Two steps: open, then confirm. */
export function DeleteExam({ action }: { action: (prev: DeleteState) => Promise<DeleteState> }) {
  const t = useTranslations("exams");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <details className="text-sm" id="delete-exam">
      <summary className="cursor-pointer text-muted-foreground hover:text-destructive">{t("delete")}</summary>
      <form action={formAction} className="mt-2 space-y-2">
        <p className="text-muted-foreground">{t("deleteHint")}</p>
        <Button type="submit" variant="destructive" size="sm" disabled={pending}>
          <Trash2 className="size-3.5" />
          {t("deleteConfirm")}
        </Button>
        {state.error && <p role="alert" className="text-destructive">{t(`errors.${state.error}`)}</p>}
      </form>
    </details>
  );
}
