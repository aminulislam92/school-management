"use client";

// Beside a candidate's details: where the board's form stands (one click a step), the school's
// form fill-up fee (bill it, then take it at the fee counter), the board's result, and taking
// them off the list.
import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Check, Receipt, Trash2 } from "lucide-react";
import type { BoardCandidateStage } from "@prisma/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "cn";
import { billCandidateAction, boardResultAction, removeCandidateAction, setStageAction } from "@/server/board/board-actions";

const STAGES = ["APPLIED", "FORM_FILLED", "ADMIT_CARD", "RESULT"] as const;

export function StageCard({ id, stage }: { id: number; stage: BoardCandidateStage }) {
  const t = useTranslations("boardExams");
  const format = useFormatter();
  const [busy, start] = useTransition();
  const at = STAGES.indexOf(stage);
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">{t("stage")}</CardTitle></CardHeader>
      <CardContent>
        <ol className="space-y-1" id="stage-steps">
          {STAGES.map((s, i) => (
            <li key={s}>
              <button
                type="button" disabled={busy || s === stage || s === "RESULT"} data-stage-step={s} aria-current={s === stage ? "step" : undefined}
                onClick={() => start(async () => { await setStageAction(id, s); })}
                className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm", s === stage ? "bg-primary/10 font-semibold" : "hover:bg-muted disabled:hover:bg-transparent")}
              >
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border text-xs", i <= at ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground")}>
                  {i < at ? <Check className="size-3.5" /> : format.number(i + 1)}
                </span>
                {t(`stages.${s}`)}
              </button>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-muted-foreground">{t("stageHint")}</p>
      </CardContent>
    </Card>
  );
}

export function FeeCard({ id, fee, collectHref, today }: { id: number; fee: { billed: boolean; total: string; paid: string; due: string }; collectHref: string; today: string }) {
  const t = useTranslations("boardExams");
  const te = useTranslations("boardExams.errors");
  const format = useFormatter();
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const [state, action, pending] = useActionState(billCandidateAction.bind(null, id), {});
  return (
    <Card id="fee-card">
      <CardHeader><CardTitle className="text-base">{t("feeTitle")}</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-2xl font-semibold tabular-nums">{taka(fee.total)}</p>
        {fee.billed ? (
          <>
            <p data-fee-state={fee.due === "0.00" ? "paid" : "due"}>
              {fee.due === "0.00" ? <span className="text-emerald-700 dark:text-emerald-400">{t("paidAll")}</span> : t("billedDue", { paid: taka(fee.paid), due: taka(fee.due) })}
            </p>
            <Link href={collectHref} className={buttonVariants({ variant: fee.due === "0.00" ? "outline" : "default", size: "sm" })} id="go-collect">
              <Receipt className="size-4" />{t(fee.due === "0.00" ? "seeReceipt" : "collect")}
            </Link>
          </>
        ) : Number(fee.total) > 0 ? (
          <form action={action} className="space-y-2" id="bill-form">
            <p className="text-muted-foreground">{t("billHint")}</p>
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">{t("dueDate")}</span>
              <Input type="date" name="dueDate" defaultValue={today} />
            </label>
            <Button type="submit" size="sm" disabled={pending} id="bill-fee">{t("bill")}</Button>
          </form>
        ) : (
          <p className="text-muted-foreground">{t("noFeeYet")}</p>
        )}
        {state.error && <p className="text-destructive" role="alert">{te.has(state.error) ? te(state.error) : state.error}</p>}
      </CardContent>
    </Card>
  );
}

export function ResultCard({ id, passed, gpa }: { id: number; passed: boolean | null; gpa: string | null }) {
  const t = useTranslations("boardExams");
  const te = useTranslations("boardExams.errors");
  const [state, action, pending] = useActionState(boardResultAction.bind(null, id), {});
  const [choice, setChoice] = useState(passed === null ? "" : passed ? "yes" : "no");
  return (
    <Card id="result-card">
      <CardHeader><CardTitle className="text-base">{t("boardResult")}</CardTitle></CardHeader>
      <CardContent>
        <form action={action} className="space-y-2 text-sm">
          <div key={state.at ?? 0} className="space-y-2">
            <div className="flex gap-4">
              {(["yes", "no"] as const).map((x) => (
                <label key={x} className="flex items-center gap-1.5">
                  <input type="radio" name="passed" value={x} defaultChecked={choice === x} onChange={() => setChoice(x)} className="size-4 accent-primary" />
                  {t(x === "yes" ? "passed" : "failed")}
                </label>
              ))}
            </div>
            {choice === "yes" && (
              <label className="block space-y-1">
                <span className="text-xs text-muted-foreground">{t("gpa")}</span>
                <Input name="gpa" defaultValue={gpa ?? ""} inputMode="decimal" placeholder="4.50" className="w-28" />
              </label>
            )}
          </div>
          <Button type="submit" size="sm" variant="secondary" disabled={pending || !choice} id="save-result">{t("saveResult")}</Button>
          {state.error && <p className="text-destructive" role="alert">{te.has(state.error) ? te(state.error) : state.error}</p>}
          {state.done && <p className="text-emerald-700 dark:text-emerald-400" role="status">{t("saved")}</p>}
        </form>
      </CardContent>
    </Card>
  );
}

export function RemoveCard({ id, exam }: { id: number; exam: string }) {
  const t = useTranslations("boardExams");
  const te = useTranslations("boardExams.errors");
  const [state, action, pending] = useActionState(removeCandidateAction.bind(null, id, exam), {});
  return (
    <form action={action} className="space-y-2 rounded-lg border border-destructive/30 p-3 text-sm" id="remove-form">
      <p className="text-muted-foreground">{t("removeHint")}</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="sure" value="1" className="size-4 accent-destructive" />
        {t("removeSure")}
      </label>
      <Button type="submit" size="sm" variant="destructive" disabled={pending} id="remove-candidate"><Trash2 className="size-4" />{t("remove")}</Button>
      {state.error && <p className="text-destructive" role="alert">{te.has(state.error) ? te(state.error) : state.error}</p>}
    </form>
  );
}
