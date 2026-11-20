"use client";

// The choosing page's forms (T6.11): exam marks, run / again / take back, publish, the waiting
// list, taking a chosen child off, and admitting the chosen into a section; T10.2: the last day to
// get admitted (on publishing, changed later, a called child's own) and taking off those past it.
import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AutoSmsNote } from "@/components/auto-sms-note";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { SelectState } from "@/server/admission/selection-actions";

type Action = (prev: SelectState, f: FormData) => Promise<SelectState>;

/** A "last day to get admitted" date field (empty = none). */
function AdmitByField({ state, initial, id, hint }: { state: SelectState; initial: string; id: string; hint?: string }) {
  const t = useTranslations("admissionSelect");
  const err = state.errors?.admitBy;
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{t("admitBy")}</Label>
      <Input key={state.at ?? 0} id={id} name="admitBy" type="date" defaultValue={state.values?.admitBy ?? initial} className="w-44" aria-invalid={!!err} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {err && <p role="alert" className="text-xs text-destructive">{t(`errors.${err === "past" ? "admitByPast" : "admitByDate"}`)}</p>}
    </div>
  );
}

function ErrorLine({ state }: { state: SelectState }) {
  const t = useTranslations("admissionSelect.errors");
  if (!state.error) return null;
  const [key, n] = state.error.split(":");
  return <p role="alert" className="text-sm text-destructive" data-error={key}>{t(key, { n: Number(n) || 0 })}</p>;
}

type MarkRow = { id: number; appNo: string; roll: string | null; place: string | null; name: string; marks: string | null; absent: boolean; subjects: string[] };

/** "৩৯.৫" + "40" → "79.5" for the live total (display only: the server works it out again). */
function liveTotal(texts: string[]): string | null {
  let sum = 0;
  for (const t of texts) {
    const e = t.trim().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
    if (e === "") return null;
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(e)) return null;
    sum += Math.round(Number(e) * 100);
  }
  return String(sum / 100);
}

/**
 * The admission test's marks, one row per accepted child. T10.7: with subjects, a box per
 * subject and the total beside them (worked out as you type; saved by the server).
 */
export function MarksForm({ action, rows, subjects }: { action: Action; rows: MarkRow[]; subjects: { name: string; full: number }[] }) {
  const t = useTranslations("admissionSelect");
  const [state, formAction, pending] = useActionState(action, {});
  const v = (id: number, k: "marks" | "absent") => state.values?.[`${k}_${id}`];
  const sub = (id: number, i: number) => state.values?.[`sub_${id}_${i}`];
  // live totals as typed (fields stay uncontrolled; this only follows them)
  const [typed, setTyped] = useState<Record<string, string>>({});
  const subText = (r: MarkRow, i: number) => typed[`sub_${r.id}_${i}`] ?? sub(r.id, i) ?? r.subjects[i] ?? "";
  return (
    <form
      action={formAction}
      className="space-y-3"
      id="marks-form"
      onChange={(e) => {
        const el = e.target as unknown as HTMLInputElement;
        if (el.name?.startsWith("sub_")) setTyped((m) => ({ ...m, [el.name]: el.value }));
      }}
    >
      <input type="hidden" name="ids" value={rows.map((r) => r.id).join(",")} />
      <input type="hidden" name="subjects" value={subjects.length} />
      <div key={state.at ?? 0} className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-3 py-2 text-right font-medium">{t("exam.roll")}</th>
              <th className="px-3 py-2 font-medium">{t("appNo")}</th>
              <th className="px-3 py-2 font-medium">{t("child")}</th>
              {subjects.map((s) => (
                <th key={s.name} className="px-2 py-2 font-medium">
                  {s.name}
                  <span className="block text-xs font-normal text-muted-foreground">{t("exam.fullMarks", { n: s.full })}</span>
                </th>
              ))}
              <th className="px-3 py-2 font-medium">{subjects.length ? t("total") : t("marks")}</th>
              <th className="px-3 py-2 font-medium">{t("absent")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t" data-marks={r.appNo}>
                <td className="px-3 py-1.5 text-right tabular-nums">
                  {r.roll ?? "—"}
                  {r.place && <span className="block text-xs text-muted-foreground">{r.place}</span>}
                </td>
                <td className="px-3 py-1.5 font-mono">{r.appNo}</td>
                <td className="px-3 py-1.5">{r.name}</td>
                {subjects.map((s, i) => (
                  <td key={s.name} className="px-2 py-1.5">
                    <Input
                      name={`sub_${r.id}_${i}`}
                      inputMode="decimal"
                      defaultValue={sub(r.id, i) ?? r.subjects[i] ?? ""}
                      className="h-7 w-16"
                      aria-label={`${r.appNo} ${s.name}`}
                      aria-invalid={!!state.errors?.[`sub_${r.id}_${i}`]}
                    />
                  </td>
                ))}
                <td className="px-3 py-1.5">
                  {subjects.length ? (
                    <span className="font-semibold tabular-nums" data-total={r.appNo}>{liveTotal(subjects.map((_, i) => subText(r, i))) ?? (r.marks ?? "—")}</span>
                  ) : (
                    <Input name={`marks_${r.id}`} inputMode="decimal" defaultValue={v(r.id, "marks") ?? r.marks ?? ""} className="h-7 w-24" aria-label={`${r.appNo} ${t("marks")}`} aria-invalid={!!state.errors?.[`marks_${r.id}`]} />
                  )}
                </td>
                <td className="px-3 py-1.5">
                  <input type="checkbox" name={`absent_${r.id}`} defaultChecked={v(r.id, "absent") !== undefined ? v(r.id, "absent") === "on" : r.absent} className="size-4 accent-primary" aria-label={`${r.appNo} ${t("absent")}`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="marks-save">{pending ? t("saving") : t("saveMarks")}</Button>
        <span className="text-xs text-muted-foreground">{subjects.length ? t("marksHintSubjects") : t("marksHint")}</span>
        {state.done && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("marksSaved")}</span>}
      </div>
      <ErrorLine state={state} />
    </form>
  );
}

/** T10.7: a list typed one item per line (the test's rooms, or its subjects). */
export function ExamListForm({ action, kind, initial }: { action: Action; kind: "rooms" | "subjects"; initial: string }) {
  const t = useTranslations("admissionSelect.exam");
  const [state, formAction, pending] = useActionState(action, {});
  const field = kind === "rooms" ? "rooms" : "examSubjects";
  return (
    <form action={formAction} className="space-y-2" id={`exam-${kind}-form`}>
      <div className="space-y-1">
        <Label htmlFor={`exam-${kind}`}>{t(`${kind}Label`)}</Label>
        <Textarea
          key={state.at ?? 0}
          id={`exam-${kind}`}
          name={field}
          rows={4}
          defaultValue={state.values?.[field] ?? initial}
          placeholder={t(`${kind}Placeholder`)}
          className="font-mono"
          aria-invalid={!!state.error}
        />
        <p className="text-xs text-muted-foreground">{t(`${kind}Help`)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" variant="outline" disabled={pending} id={`exam-${kind}-save`}>{pending ? t("saving") : t(`${kind}Save`)}</Button>
        {state.done && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t(`${kind}Saved`)}</span>}
      </div>
      <ErrorLine state={state} />
    </form>
  );
}

/** Make the lists (again): how many wait after the seats. */
export function RunForm({ action, again, waitlist }: { action: Action; again: boolean; waitlist: number }) {
  const t = useTranslations("admissionSelect");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2" id="run-form">
      <div key={state.at ?? 0} className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="waitlist">{t("waitlist")}</Label>
          <Input id="waitlist" name="waitlist" inputMode="numeric" defaultValue={state.values?.waitlist ?? String(waitlist)} className="w-24" />
        </div>
        <Button type="submit" disabled={pending} variant={again ? "outline" : "default"} id="run-select">{pending ? t("running") : again ? t("runAgain") : t("run")}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{t(again ? "runAgainHint" : "runHint")}</p>
      {state.done && state.counts && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="run-done">{t("ran", { selected: state.counts.SELECTED ?? 0, waiting: state.counts.WAITING ?? 0, rest: state.counts.NOT_SELECTED ?? 0 })}</p>}
      <ErrorLine state={state} />
    </form>
  );
}

/** One click, no question: take a run back, send the result SMS again. */
export function OneClick({ action, label, variant = "outline", id }: { action: () => Promise<SelectState>; label: string; variant?: "outline" | "ghost"; id?: string }) {
  const [state, formAction, pending] = useActionState<SelectState>(() => action(), {});
  return (
    <form action={formAction} className="inline-flex flex-col gap-1">
      <Button type="submit" size="sm" variant={variant} disabled={pending} id={id}>{label}</Button>
      {state.sms && <AutoSmsNote sms={state.sms} kind="admission" />}
      <ErrorLine state={state} />
    </form>
  );
}

/** Publish: a note for the chosen (documents, last day) and the SMS to every parent. */
export function PublishForm({ action }: { action: Action }) {
  const t = useTranslations("admissionSelect");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" id="publish-form">
      <div key={state.at ?? 0} className="space-y-1">
        <Label htmlFor="note">{t("note")}</Label>
        <Textarea id="note" name="note" defaultValue={state.values?.note ?? ""} placeholder={t("notePlaceholder")} maxLength={1000} rows={3} />
      </div>
      <AdmitByField state={state} initial="" id="publish-admit-by" hint={t("admitByHint")} />
      <Label className="flex items-center gap-2 text-sm font-normal">
        <input type="checkbox" name="sms" defaultChecked className="size-4 accent-primary" />{t("smsAll")}
      </Label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="publish-result">{pending ? t("publishing") : t("publish")}</Button>
        <span className="text-xs text-muted-foreground">{t("publishHint")}</span>
      </div>
      {state.sms && <AutoSmsNote sms={state.sms} kind="admission" />}
      <ErrorLine state={state} />
    </form>
  );
}

/** The first child on the waiting list gets the seat. */
export function CallNextForm({ action, next, calledBy }: { action: Action; next: string | null; calledBy: string }) {
  const t = useTranslations("admissionSelect");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2" id="call-next">
      {next && <AdmitByField state={state} initial={calledBy} id="call-admit-by" />}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending || !next}>{next ? t("callNext", { appNo: next }) : t("noneWaiting")}</Button>
        <Label className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
          <input type="checkbox" name="sms" defaultChecked className="size-4 accent-primary" />{t("smsParent")}
        </Label>
      </div>
      {state.done && state.values?.called && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("called", { appNo: state.values.called })}</p>}
      {state.sms && <AutoSmsNote sms={state.sms} kind="admission" />}
      <ErrorLine state={state} />
    </form>
  );
}

/** The class's last day, after publishing: the chosen still on the class's day move with it. */
export function AdmitByForm({ action, initial }: { action: Action; initial: string }) {
  const t = useTranslations("admissionSelect");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2" id="admit-by-form" noValidate>
      <div className="flex flex-wrap items-end gap-3">
        <AdmitByField state={state} initial={initial} id="seat-admit-by" />
        <Button type="submit" size="sm" variant="outline" disabled={pending}>{t("saveAdmitBy")}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("admitByMoveHint")}</p>
      {state.done && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("admitBySaved", { n: state.counts?.moved ?? 0 })}</p>}
      <ErrorLine state={state} />
    </form>
  );
}

/** Those past their last day: off the list, and as many called from the waiting list. */
export function LapseForm({ action, lapsedCount, waitingCount, calledBy }: { action: Action; lapsedCount: number; waitingCount: number; calledBy: string }) {
  const t = useTranslations("admissionSelect");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" id="lapse-form" noValidate>
      <p className="text-sm">{t("lapseExplain", { lapsed: lapsedCount, called: Math.min(lapsedCount, waitingCount) })}</p>
      {waitingCount > 0 && <AdmitByField state={state} initial={calledBy} id="lapse-admit-by" hint={t("calledByHint")} />}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" variant="destructive" disabled={pending} id="lapse-submit">{pending ? t("lapsing") : t("lapse", { n: lapsedCount })}</Button>
        {waitingCount > 0 && (
          <Label className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
            <input type="checkbox" name="sms" defaultChecked className="size-4 accent-primary" />{t("smsCalled")}
          </Label>
        )}
      </div>
      {state.done && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("lapsedDone", { lapsed: state.counts?.lapsed ?? 0, called: state.counts?.called ?? 0 })}</p>}
      {state.sms && <AutoSmsNote sms={state.sms} kind="admission" />}
      <ErrorLine state={state} />
    </form>
  );
}

/** T10.3: switch the online admission fee on or off for the class. */
export function AdmitFeeToggle({ action, on, disabled }: { action: Action; on: boolean; disabled: boolean }) {
  const t = useTranslations("admissionSelect");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2" id="admit-fee-toggle">
      <input type="hidden" name="on" value={on ? "" : "1"} />
      <Button type="submit" size="sm" variant={on ? "outline" : "default"} disabled={pending || (!on && disabled)}>
        {on ? t("fee.turnOff") : t("fee.turnOn")}
      </Button>
      {state.done && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("saved")}</p>}
      <ErrorLine state={state} />
    </form>
  );
}

/** Take a chosen (or waiting) child off: the reason is shown to the parent. */
export function CancelForm({ action, appNo }: { action: Action; appNo: string }) {
  const t = useTranslations("admissionSelect");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <details className="text-left">
      <summary className="cursor-pointer text-xs text-destructive">{t("takeOff")}</summary>
      <form action={formAction} className="mt-1 flex flex-wrap gap-1" data-cancel={appNo}>
        <Input key={state.at ?? 0} name="reason" placeholder={t("takeOffReason")} maxLength={300} className="h-7 w-44" aria-label={t("takeOffReason")} aria-invalid={!!state.errors?.reason} />
        <Button type="submit" size="sm" variant="destructive" disabled={pending} className="h-7">{t("takeOffConfirm")}</Button>
      </form>
      {state.errors?.reason && <p role="alert" className="text-xs text-destructive">{t("errors.reason")}</p>}
      <ErrorLine state={state} />
    </details>
  );
}

/** Admit all the chosen into one section; those who don't fit are listed with why. */
export function AdmitAllForm({ action, sections }: { action: Action; sections: { id: number; name: string }[] }) {
  const t = useTranslations("admissionSelect");
  const te = useTranslations("admission.errors");
  const [state, formAction, pending] = useActionState(action, {});
  const why = (code: string) => {
    const [key, arg] = code.split(":");
    if (key === "guardianForm") return t("errors.guardianForm");
    return te.has(key) ? te(key, { n: arg && /^\d+$/.test(arg) ? Number(arg) : (arg ?? ""), code: arg ?? "" }) : code;
  };
  const admitted = state.outcomes?.filter((o) => o.ok) ?? [];
  const left = state.outcomes?.filter((o) => !o.ok) ?? [];
  return (
    <form action={formAction} className="space-y-3" id="admit-all">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="admit-section">{t("section")}</Label>
          <select id="admit-section" name="sectionId" defaultValue={sections[0]?.id} className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm">
            {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <Button type="submit" disabled={pending || sections.length === 0}>{pending ? t("admitting") : t("admitAll")}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("admitAllHint")}</p>
      {state.done && (
        <div role="status" className="space-y-1 text-sm" id="admit-done">
          <p className="text-emerald-700 dark:text-emerald-400">{t("admittedN", { n: admitted.length })}</p>
          {left.length > 0 && (
            <ul className="list-disc pl-5 text-amber-800 dark:text-amber-300">
              {left.map((o) => !o.ok && (
                <li key={o.applicationId} data-left={o.appNo}>
                  {o.appNo}: {why(o.error)} — <Link href={`/admin/students/new?application=${o.applicationId}`} className="underline underline-offset-4">{t("useForm")}</Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <ErrorLine state={state} />
    </form>
  );
}

/** The admission test's date and time, place and rules (EXAM classes, before the result). */
export function ExamScheduleForm({ action, values }: { action: Action; values: { examAt: string; examPlace: string; examNote: string } }) {
  const t = useTranslations("admissionSelect.exam");
  const [state, formAction, pending] = useActionState(action, {});
  const v = { ...values, ...state.values };
  const err = (k: string) => state.errors?.[k] && <p role="alert" className="text-sm text-destructive" data-error={k}>{t(`errors.${state.errors[k]}`)}</p>;
  return (
    <form action={formAction} className="space-y-3" id="exam-form">
      <div key={state.at ?? 0} className="grid gap-3 sm:grid-cols-[14rem_1fr]">
        <div className="space-y-1">
          <Label htmlFor="examAt">{t("at")}</Label>
          <Input id="examAt" name="examAt" type="datetime-local" defaultValue={v.examAt} aria-invalid={!!state.errors?.examAt} />
          {err("examAt")}
        </div>
        <div className="space-y-1">
          <Label htmlFor="examPlace">{t("place")}</Label>
          <Input id="examPlace" name="examPlace" defaultValue={v.examPlace} maxLength={200} placeholder={t("placeHint")} aria-invalid={!!state.errors?.examPlace} />
          {err("examPlace")}
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="examNote">{t("note")}</Label>
          <Textarea id="examNote" name="examNote" defaultValue={v.examNote} rows={3} maxLength={1000} placeholder={t("noteHint")} />
          <p className="text-xs text-muted-foreground">{t("noteHelp")}</p>
          {err("examNote")}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="exam-save">{pending ? t("saving") : t("save")}</Button>
        {state.done && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("saved")}</span>}
      </div>
      <ErrorLine state={state} />
    </form>
  );
}

/** Give test rolls to the accepted children who have none yet. */
export function RollsButton({ action, waiting }: { action: () => Promise<SelectState>; waiting: number }) {
  const t = useTranslations("admissionSelect.exam");
  const [state, formAction, pending] = useActionState<SelectState>(() => action(), {});
  return (
    <form action={formAction} className="inline-flex flex-col gap-1">
      <Button type="submit" size="sm" variant={waiting > 0 ? "default" : "outline"} disabled={pending || waiting === 0} id="give-rolls">{t("giveRolls", { n: waiting })}</Button>
      {state.done && state.counts && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="rolls-done">{t("rollsGiven", { from: state.counts.from, to: state.counts.to })}</span>}
      <ErrorLine state={state} />
    </form>
  );
}
