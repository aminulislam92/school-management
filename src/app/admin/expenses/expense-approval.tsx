"use client";

// T21.4 on the expenses page: the bill's picture / PDF (upload through /api/files/upload, kind
// expenseVoucher; open it through a signed address), and an approver's answer to a waiting expense.
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, FileUp, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { decideExpenseAction, type ExpenseDecideState } from "@/server/expenses/expense-actions";

const MAX_MB = 5;

/** The voucher: a link to it when there is one, and a button to add or replace it. */
export function VoucherButton({ expenseId, url }: { expenseId: number; url: string | null }) {
  const t = useTranslations("expenses.voucher");
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(f: File) {
    setError(null);
    if (f.size > MAX_MB * 1024 * 1024) return setError(t("errors.tooBig", { mb: MAX_MB }));
    setBusy(true);
    try {
      const body = new FormData();
      body.set("kind", "expenseVoucher");
      body.set("expenseId", String(expenseId));
      body.set("file", f);
      const data = (await (await fetch("/api/files/upload", { method: "POST", body })).json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!data.ok) setError(t(`errors.${data.error && ["tooBig", "type", "empty", "storageFull", "readOnly"].includes(data.error) ? data.error : "failed"}`, { mb: MAX_MB }));
      else router.refresh();
    } catch {
      setError(t("errors.failed", { mb: MAX_MB }));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1 print:hidden" data-voucher={expenseId}>
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-xs text-primary hover:underline"><Paperclip className="size-3" />{t("open")}</a>
      )}
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
      <Button type="button" variant="ghost" size="sm" className="h-6 px-1.5 text-xs" disabled={busy} onClick={() => file.current?.click()}>
        <FileUp className="size-3" />{busy ? t("uploading") : url ? t("replace") : t("add")}
      </Button>
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

/** Approve (with the committee's resolution number, if any) or refuse (with a reason). */
export function DecideExpense({ id }: { id: number }) {
  const t = useTranslations("expenses.approval");
  const [state, action, pending] = useActionState(decideExpenseAction, {} as ExpenseDecideState);
  return (
    <div className="space-y-1" data-decide={id}>
      <form action={action} className="flex flex-wrap gap-1">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="decision" value="approve" />
        <Input name="resolutionNo" maxLength={60} placeholder={t("resolutionNo")} className="h-8 w-40 text-xs" />
        <Button type="submit" size="sm" disabled={pending}><Check className="size-4" />{t("approve")}</Button>
      </form>
      <details>
        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-destructive">{t("reject")}</summary>
        <form action={action} className="mt-1 flex flex-wrap gap-1">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="decision" value="reject" />
          <Input name="reason" maxLength={200} placeholder={t("reason")} className="h-8 w-48 text-xs" aria-invalid={state.error === "reason"} />
          <Button type="submit" size="sm" variant="destructive" disabled={pending}><X className="size-4" />{t("rejectConfirm")}</Button>
        </form>
      </details>
      {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
    </div>
  );
}
