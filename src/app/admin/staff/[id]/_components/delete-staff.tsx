"use client";

// T2.20: at the bottom of a staff member's page — delete someone added by mistake. Two clicks
// (delete → yes, delete). When they have work on record, the page lists it instead and points to
// "mark as left" (the button at the top), so no real history is lost.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DeleteStaffState } from "@/server/staff/staff-actions";
import type { StaffRecord } from "@/server/staff/staff-delete";

export function DeleteStaff({ action, records, self }: { action: (prev: DeleteStaffState) => Promise<DeleteStaffState>; records: Partial<Record<StaffRecord, number>>; self: boolean }) {
  const t = useTranslations("staffDelete");
  const [state, formAction, pending] = useActionState(action, {});
  const [asking, setAsking] = useState(false);
  const shown = state.records ?? records;
  const kept = Object.entries(shown) as [StaffRecord, number][];

  if (self) return <p className="text-sm text-muted-foreground">{t("self")}</p>;
  if (kept.length || state.error === "hasRecords") {
    return (
      <div className="space-y-2 text-sm" id="staff-delete-kept">
        <p>{t("kept")}</p>
        {kept.length > 0 && (
          <ul className="list-inside list-disc text-muted-foreground">
            {kept.map(([k, n]) => <li key={k}>{t(`records.${k}`, { n })}</li>)}
          </ul>
        )}
        <p className="text-muted-foreground">{t("markLeft")}</p>
      </div>
    );
  }
  return (
    <form action={formAction} className="space-y-3" id="staff-delete">
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      {asking ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="destructive" disabled={pending} id="staff-delete-confirm">
            <Trash2 className="size-4" />
            {pending ? t("deleting") : t("confirm")}
          </Button>
          <Button type="button" variant="outline" onClick={() => setAsking(false)} disabled={pending}>{t("cancel")}</Button>
        </div>
      ) : (
        <Button type="button" variant="outline" className="border-destructive/50 text-destructive hover:bg-destructive/10" onClick={() => setAsking(true)} id="staff-delete-open">
          <Trash2 className="size-4" />
          {t("button")}
        </Button>
      )}
    </form>
  );
}
