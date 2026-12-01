"use client";

// The lending desk (T16.5): the one scan box (a card, a Student ID or a book's accession number;
// the mobile scanner types into it), the return confirmation (an admin may waive the fine with a
// reason), and accounts' row for a staff member's due (paid with the receipt number / waived).
import { useActionState, useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, CornerDownLeft, ScanLine, TriangleAlert, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DeskState, ReturnState } from "@/server/library/desk-actions";
import type { DueState } from "@/server/library/dues-actions";

export function DeskScanForm({ action, member }: { action: (p: DeskState, f: FormData) => Promise<DeskState>; member: string | null }) {
  const t = useTranslations("libraryDesk");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  const box = useRef<HTMLInputElement>(null);
  // after every scan the box is empty and ready for the next one
  useEffect(() => {
    box.current?.focus();
  }, [state.at]);
  const date = (ymd: string) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  return (
    <form action={formAction} className="space-y-3" id="desk-scan">
      {member ? <input type="hidden" name="member" value={member} /> : null}
      <div className="flex gap-2">
        <Input key={state.at ?? 0} ref={box} name="code" autoFocus autoComplete="off" placeholder={member ? t("scanBook") : t("scanMember")} aria-label={t("scanLabel")} className="h-11 text-base" />
        <Button type="submit" disabled={pending} className="h-11"><ScanLine className="size-4" />{t("go")}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("scanHint")}</p>
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`, { code: state.code ?? "" })}</p>}
      {state.lent && (
        <div role="status" id="desk-lent" className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm dark:border-emerald-800 dark:bg-emerald-950/40">
          <p className="inline-flex items-center gap-1 font-medium text-emerald-800 dark:text-emerald-300"><CheckCircle2 className="size-4" />{t("lent", { accession: state.lent.accession, date: date(state.lent.dueOn) })}</p>
          {state.lent.warnings.includes("overdue") && <p className="mt-1 text-amber-700 dark:text-amber-400">{t("warnOverdue")}</p>}
        </div>
      )}
      {state.refused && (
        <div role="alert" id="desk-refused" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p className="inline-flex items-center gap-1 font-medium text-destructive"><TriangleAlert className="size-4" />{t("refused", { accession: state.refused.accession })}</p>
          <ul className="mt-1 list-disc pl-5">{state.refused.reasons.map((r) => <li key={r}>{t(`reasons.${r}`)}</li>)}</ul>
        </div>
      )}
    </form>
  );
}

export function ReturnForm({ action, member, canWaive, fine }: { action: (p: ReturnState, f: FormData) => Promise<ReturnState>; member: string | null; canWaive: boolean; fine: string }) {
  const t = useTranslations("libraryDesk");
  const [state, formAction, pending] = useActionState(action, {});
  const [waive, setWaive] = useState(false);
  return (
    <form action={formAction} className="space-y-3" id="desk-return">
      {member ? <input type="hidden" name="member" value={member} /> : null}
      {canWaive && Number(fine) > 0 && (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="waive" onChange={(e) => setWaive(e.target.checked)} className="size-4" />
            {t("waive")}
          </label>
          {waive && <Input name="reason" maxLength={200} placeholder={t("waiveReason")} aria-label={t("waiveReason")} />}
        </div>
      )}
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`, { code: "" })}</p>}
      <Button type="submit" disabled={pending} id="desk-return-confirm" autoFocus><CornerDownLeft className="size-4" />{t("takeBack")}</Button>
    </form>
  );
}

export function DueSettleForm({ action, canWaive }: { action: (p: DueState, f: FormData) => Promise<DueState>; canWaive: boolean }) {
  const t = useTranslations("libraryDues");
  const [state, formAction, pending] = useActionState(action, {});
  const [waiving, setWaiving] = useState(false);
  if (state.done) return <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t(`done.${state.done}`)}</span>;
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      {waiving ? (
        <>
          <Input name="reason" maxLength={200} placeholder={t("reason")} aria-label={t("reason")} className="h-8 w-48" />
          <Button type="submit" name="intent" value="waive" size="sm" variant="outline" disabled={pending}>{t("waive")}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setWaiving(false)}><Undo2 className="size-3.5" /></Button>
        </>
      ) : (
        <>
          <Input name="receiptNo" maxLength={40} placeholder={t("receiptNo")} aria-label={t("receiptNo")} className="h-8 w-36" />
          <Button type="submit" name="intent" value="paid" size="sm" disabled={pending}>{t("paid")}</Button>
          {canWaive && <Button type="button" size="sm" variant="ghost" onClick={() => setWaiving(true)}>{t("waiveOpen")}</Button>}
        </>
      )}
      {state.error && <span role="alert" className="w-full text-xs text-destructive">{t(`errors.${state.error}`)}</span>}
    </form>
  );
}
