"use client";

// The school's form fill-up fee for each kind of candidate: an amount, plus so much a subject for
// one who sits only some (a new candidate's fee starts from it; it can be changed per candidate).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { BoardCandidateKind, BoardExam } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { feeRulesAction } from "@/server/board/board-actions";
import { CANDIDATE_KINDS, sitsAll } from "@/server/services/board";

export function FeeRulesForm({ exam, rules }: { exam: BoardExam; rules: Partial<Record<BoardCandidateKind, { amount: string; perSubject: string }>> }) {
  const t = useTranslations("boardExams");
  const [state, action, pending] = useActionState(feeRulesAction.bind(null, exam), {});
  const errors = state.errors ?? {};
  return (
    <form action={action} className="space-y-3" id="fee-rules-form">
      <div key={state.at ?? 0} className="overflow-x-auto">
        <table className="text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr><th className="py-1 pr-3 font-medium">{t("kind")}</th><th className="py-1 pr-3 font-medium">{t("feeBase")}</th><th className="py-1 font-medium">{t("feePerSubject")}</th></tr>
          </thead>
          <tbody>
            {CANDIDATE_KINDS.map((k) => (
              <tr key={k}>
                <td className="py-1 pr-3">{t(`kinds.${k}`)}</td>
                <td className="py-1 pr-3"><Input name={`fee_${k}`} defaultValue={rules[k]?.amount ?? ""} inputMode="decimal" className="w-28" aria-invalid={!!errors[`fee_${k}`]} aria-label={`${t(`kinds.${k}`)} ${t("feeBase")}`} /></td>
                <td className="py-1">
                  {sitsAll(k) ? <span className="text-xs text-muted-foreground">—</span> : <Input name={`per_${k}`} defaultValue={rules[k]?.perSubject ?? ""} inputMode="decimal" className="w-28" aria-invalid={!!errors[`per_${k}`]} aria-label={`${t(`kinds.${k}`)} ${t("feePerSubject")}`} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {Object.keys(errors).length > 0 && <p className="text-sm text-destructive">{t("errors.fee")}</p>}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending} id="fee-rules-save">{pending ? t("saving") : t("feeRulesSave")}</Button>
        {state.done && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("saved")}</span>}
      </div>
    </form>
  );
}
