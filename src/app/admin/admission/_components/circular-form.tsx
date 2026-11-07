"use client";

// The admission circular (T6.9): title, session, dates, notes, and a row per class —
// seats (empty = not admitting), application fee, and how children are chosen.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Lock, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CircularState } from "@/server/admission/admission-actions";
import { NOTES_MAX, SELECTIONS, TITLE_MAX } from "@/server/admission/admission-schema";

const select = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export type CircularClass = { id: number; name: string; applied: number };
export type CircularSession = { id: number; name: string };

export function CircularForm({ action, sessions, classes, initial }: {
  action: (prev: CircularState, f: FormData) => Promise<CircularState>;
  sessions: CircularSession[];
  classes: CircularClass[];
  initial: Record<string, string>;
}) {
  const t = useTranslations("onlineAdmission");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? initial;
  const err = (f: string) => state.errors?.[f] && <p className="text-xs text-destructive" role="alert" data-error={f}>{t(`errors.${state.errors[f]}`)}</p>;
  const anyApplied = classes.some((c) => c.applied > 0);

  return (
    <form action={formAction} className="space-y-6" id="circular-form">
      <div key={state.at ?? 0} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="title">{t("titleField")}</Label>
            <Input id="title" name="title" maxLength={TITLE_MAX} defaultValue={v.title} placeholder={t("titlePlaceholder")} aria-invalid={!!state.errors?.title} />
            {err("title")}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sessionId">{t("session")}</Label>
            <select id="sessionId" name="sessionId" defaultValue={v.sessionId} className={select} aria-invalid={!!state.errors?.sessionId}>
              <option value="">{t("pick")}</option>
              {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {anyApplied && <p className="text-xs text-muted-foreground">{t("sessionLocked")}</p>}
            {err("sessionId")}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="applyFrom">{t("applyFrom")}</Label>
              <Input id="applyFrom" name="applyFrom" type="date" defaultValue={v.applyFrom} aria-invalid={!!state.errors?.applyFrom} />
              {err("applyFrom")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="applyTo">{t("applyTo")}</Label>
              <Input id="applyTo" name="applyTo" type="date" defaultValue={v.applyTo} aria-invalid={!!state.errors?.applyTo} />
              {err("applyTo")}
            </div>
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("seatsTitle")}</legend>
          <p className="text-xs text-muted-foreground">{t("seatsHint")}</p>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[34rem] text-sm" id="seat-table">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("class")}</th>
                  <th className="w-28 px-3 py-2 font-medium">{t("seats")}</th>
                  <th className="w-32 px-3 py-2 font-medium">{t("fee")}</th>
                  <th className="w-44 px-3 py-2 font-medium">{t("selection")}</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => (
                  <tr key={c.id} className="border-t align-top" data-class={c.id}>
                    <td className="px-3 py-2">
                      <span className="font-medium">{c.name}</span>
                      {c.applied > 0 && <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3" />{t("appliedN", { n: c.applied })}</span>}
                    </td>
                    <td className="px-3 py-2">
                      <Input name={`seats_${c.id}`} inputMode="numeric" defaultValue={v[`seats_${c.id}`]} placeholder="—" aria-label={t("seatsFor", { class: c.name })} aria-invalid={!!state.errors?.[`seats_${c.id}`]} />
                      {err(`seats_${c.id}`)}
                    </td>
                    <td className="px-3 py-2">
                      <Input name={`fee_${c.id}`} inputMode="decimal" defaultValue={v[`fee_${c.id}`]} placeholder="0" readOnly={c.applied > 0} aria-label={t("feeFor", { class: c.name })} aria-invalid={!!state.errors?.[`fee_${c.id}`]} />
                      {err(`fee_${c.id}`)}
                    </td>
                    <td className="px-3 py-2">
                      <select name={`selection_${c.id}`} defaultValue={v[`selection_${c.id}`] || "LOTTERY"} className={select} aria-label={t("selectionFor", { class: c.name })}>
                        {SELECTIONS.map((s) => <option key={s} value={s}>{t(`selections.${s}`)}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {err("seats")}
        </fieldset>

        <div className="space-y-1.5">
          <Label htmlFor="notes">{t("notes")}</Label>
          <Textarea id="notes" name="notes" rows={7} maxLength={NOTES_MAX} defaultValue={v.notes} placeholder={t("notesPlaceholder")} aria-invalid={!!state.errors?.notes} />
          {err("notes")}
        </div>
      </div>
      {err("form")}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} id="circular-save"><Save className="size-4" />{pending ? t("saving") : t("save")}</Button>
        {state.done && <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("saved")}</span>}
      </div>
    </form>
  );
}
