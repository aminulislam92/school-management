"use client";

// The register's "জের": days of each kind of leave a staff member had already taken this year
// before the school started using the app (admin).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OpeningState } from "@/server/staff/leave-actions";
import { NOTE_MAX } from "@/server/staff/leave-schema";

export function OpeningForm({
  action,
  types,
  note,
}: {
  action: (prev: OpeningState, formData: FormData) => Promise<OpeningState>;
  types: { id: number; label: string; days: number }[];
  note: string;
}) {
  const t = useTranslations("leave");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.error ? state.values : undefined;
  return (
    <form action={formAction} className="space-y-3" id="opening-form">
      <div key={state.at ?? 0} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          {types.map((ty) => (
            <div key={ty.id} className="space-y-1">
              <Label htmlFor={`op-${ty.id}`}>{ty.label}</Label>
              <Input id={`op-${ty.id}`} name={`t:${ty.id}`} inputMode="numeric" defaultValue={v?.[`t:${ty.id}`] ?? (ty.days ? String(ty.days) : "")} placeholder="0" className="w-24" />
            </div>
          ))}
        </div>
        <div className="space-y-1">
          <Label htmlFor="op-note">{t("note")}</Label>
          <Input id="op-note" name="note" maxLength={NOTE_MAX} defaultValue={v?.note ?? note} placeholder={t("openingNoteHint")} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {t("save")}
        </Button>
        {state.changed !== undefined && !state.error && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {state.changed ? t("openingSaved") : t("unchanged")}
          </span>
        )}
        {state.error && (
          <span role="alert" className="text-sm text-destructive">
            {t(`errors.${state.error}`)}
          </span>
        )}
      </div>
    </form>
  );
}
