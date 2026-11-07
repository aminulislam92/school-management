"use client";

// The admission circular (T6.9): title, session, dates, notes, and a row per class —
// seats (empty = not admitting), application fee, how children are chosen, open or stopped,
// and (optional) the class's own dates inside the circular's.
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

export type CircularClass = { id: number; name: string; applied: number; ssc: boolean }; // ssc: the form asks the SSC result (11-12)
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
          <div className="space-y-1.5">
            <Label htmlFor="ageOn">{t("ageOn")}</Label>
            <Input id="ageOn" name="ageOn" type="date" defaultValue={v.ageOn} className="sm:w-56" aria-invalid={!!state.errors?.ageOn} />
            <p className="text-xs text-muted-foreground">{t("ageOnHint")}</p>
            {err("ageOn")}
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("seatsTitle")}</legend>
          <p className="text-xs text-muted-foreground">{t("seatsHint")}</p>
          <div className="divide-y rounded-md border" id="seat-table">
            <div className="hidden gap-3 bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[1fr_6rem_7rem_9rem_7.5rem]">
              <span>{t("class")}</span><span>{t("seats")}</span><span>{t("fee")}</span><span>{t("selection")}</span><span>{t("classStatus")}</span>
            </div>
            {classes.map((c) => (
              <div key={c.id} className="space-y-2 px-3 py-3" data-class={c.id}>
                <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-[1fr_6rem_7rem_9rem_7.5rem]">
                  <div className="col-span-2 md:col-span-1">
                    <span className="font-medium">{c.name}</span>
                    {c.applied > 0 && <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3" />{t("appliedN", { n: c.applied })}</span>}
                  </div>
                  <div>
                    <Input name={`seats_${c.id}`} inputMode="numeric" defaultValue={v[`seats_${c.id}`]} placeholder="—" aria-label={t("seatsFor", { class: c.name })} aria-invalid={!!state.errors?.[`seats_${c.id}`]} />
                    {err(`seats_${c.id}`)}
                  </div>
                  <div>
                    <Input name={`fee_${c.id}`} inputMode="decimal" defaultValue={v[`fee_${c.id}`]} placeholder="0" readOnly={c.applied > 0} aria-label={t("feeFor", { class: c.name })} aria-invalid={!!state.errors?.[`fee_${c.id}`]} />
                    {err(`fee_${c.id}`)}
                  </div>
                  <select name={`selection_${c.id}`} defaultValue={v[`selection_${c.id}`] || "LOTTERY"} className={select} aria-label={t("selectionFor", { class: c.name })}>
                    {SELECTIONS.filter((s) => s !== "MERIT" || c.ssc).map((s) => <option key={s} value={s}>{t(`selections.${s}`)}</option>)}
                  </select>
                  <select name={`status_${c.id}`} defaultValue={v[`status_${c.id}`] || "OPEN"} className={select} aria-label={t("statusFor", { class: c.name })}>
                    <option value="OPEN">{t("classOpen")}</option>
                    <option value="CLOSED">{t("classClosed")}</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>{t("ownDates")}</span>
                  <Input type="date" name={`from_${c.id}`} defaultValue={v[`from_${c.id}`]} className="h-7 w-36 text-xs" aria-label={t("fromFor", { class: c.name })} aria-invalid={!!state.errors?.[`from_${c.id}`]} />
                  <span aria-hidden>–</span>
                  <Input type="date" name={`to_${c.id}`} defaultValue={v[`to_${c.id}`]} className="h-7 w-36 text-xs" aria-label={t("toFor", { class: c.name })} aria-invalid={!!state.errors?.[`to_${c.id}`]} />
                  {err(`from_${c.id}`)}
                  {err(`to_${c.id}`)}
                  <span className="ml-0 sm:ml-4">{t("ageLimit")}</span>
                  <Input name={`minAge_${c.id}`} inputMode="numeric" defaultValue={v[`minAge_${c.id}`]} placeholder={t("ageMin")} className="h-7 w-16 text-xs" aria-label={t("minAgeFor", { class: c.name })} aria-invalid={!!state.errors?.[`minAge_${c.id}`]} />
                  <span aria-hidden>–</span>
                  <Input name={`maxAge_${c.id}`} inputMode="numeric" defaultValue={v[`maxAge_${c.id}`]} placeholder={t("ageMax")} className="h-7 w-16 text-xs" aria-label={t("maxAgeFor", { class: c.name })} aria-invalid={!!state.errors?.[`maxAge_${c.id}`]} />
                  <span>{t("years")}</span>
                  {err(`minAge_${c.id}`)}
                  {err(`maxAge_${c.id}`)}
                  {err(`selection_${c.id}`)}
                </div>
              </div>
            ))}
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
