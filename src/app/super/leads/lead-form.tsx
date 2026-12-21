"use client";

// One lead's follow-up on /super/leads: where it stands and a note. The boxes start again from
// what was saved (keyed by it): React empties a form after its action runs.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { updateLeadAction, type LeadState } from "@/server/product/product-actions";
import { DEMO_STATUSES } from "@/server/product/product-site-schema";

export function LeadForm({ id, status, note }: { id: number; status: string; note: string }) {
  const t = useTranslations("superLeads");
  const [state, action, pending] = useActionState<LeadState, FormData>(updateLeadAction, {});
  return (
    <form action={action} className="space-y-2" id={`lead-form-${id}`}>
      <input type="hidden" name="leadId" value={id} />
      <label className="block text-xs font-medium" htmlFor={`lead-status-${id}`}>{t("status")}</label>
      <select key={`s-${status}`} id={`lead-status-${id}`} name="status" defaultValue={status} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
        {DEMO_STATUSES.map((s) => (
          <option key={s} value={s}>{t(`statuses.${s}`)}</option>
        ))}
      </select>
      <label className="block text-xs font-medium" htmlFor={`lead-note-${id}`}>{t("note")}</label>
      <textarea key={`n-${note}`} id={`lead-note-${id}`} name="note" defaultValue={note} maxLength={500} rows={2} className="w-full rounded-md border bg-background px-2 py-1.5 text-sm" />
      {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          <Save className="size-3.5" />
          {t("save")}
        </Button>
        {state.done && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700">
            <CheckCircle2 className="size-4" />
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}
