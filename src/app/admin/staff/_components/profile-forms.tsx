"use client";

// The staff profile's forms (T11.2): personal, emergency contact, addresses, job, bank, and the
// rows (exams passed, trainings, earlier jobs). useActionState + a server action each; the fields
// stay uncontrolled (defaultValue) and come back from `state.values` after a failed save.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { PlacePick } from "@/app/admission/_components/place-pick";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ProfileState } from "@/server/staff/profile-actions";
import { BLOOD_GROUPS, EMPLOYMENT, EXAM_NAMES, GENDERS, MARITAL, RELIGIONS, RESULT_KINDS } from "@/server/staff/profile-schema";
import { selectClass } from "../../students/_components/student-fields";

type Action = (prev: ProfileState, f: FormData) => Promise<ProfileState>;
type Values = Record<string, string>;

export const BLOOD_LABEL: Record<string, string> = { A_POS: "A+", A_NEG: "A−", B_POS: "B+", B_NEG: "B−", AB_POS: "AB+", AB_NEG: "AB−", O_POS: "O+", O_NEG: "O−" };
const placeLook = { field: selectClass, label: "mb-1.5 block text-sm font-medium" };

/** The pieces every form here shares: a field, a select, its error, the saved line, the button. */
function useProfileForm(action: Action, initial: Values) {
  const t = useTranslations("staffProfile");
  const te = useTranslations("staffProfile.errors");
  const [state, formAction, pending] = useActionState(action, {});
  const v = { ...initial, ...state.values };
  const err = (name: string) => state.errors?.[name];
  const errorLine = (name: string) =>
    err(name) && <p role="alert" className="text-xs text-destructive" data-error={name}>{te(err(name)!)}</p>;
  const field = (name: string, props: React.ComponentProps<typeof Input> = {}, label = t(`f.${name}`)) => (
    <div className="space-y-1.5">
      <Label htmlFor={`p-${name}`}>{label}</Label>
      <Input id={`p-${name}`} name={name} defaultValue={v[name] ?? ""} aria-invalid={!!err(name)} {...props} />
      {errorLine(name)}
    </div>
  );
  const select = (name: string, options: readonly string[], text: (o: string) => string, label = t(`f.${name}`)) => (
    <div className="space-y-1.5">
      <Label htmlFor={`p-${name}`}>{label}</Label>
      <select id={`p-${name}`} name={name} defaultValue={v[name] ?? ""} className={selectClass} aria-invalid={!!err(name)}>
        <option value="">{t("pick")}</option>
        {options.map((o) => <option key={o} value={o}>{text(o)}</option>)}
      </select>
      {errorLine(name)}
    </div>
  );
  const footer = (label = t("save")) => (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending}>{pending ? t("saving") : label}</Button>
      {state.saved && <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t(state.saved)}</span>}
      {errorLine("form")}
    </div>
  );
  return { t, state, formAction, v, field, select, footer, errorLine };
}

export function PersonalForm({ action, initial }: { action: Action; initial: Values }) {
  const { t, state, formAction, field, select, footer } = useProfileForm(action, initial);
  return (
    <form action={formAction} className="space-y-4" id="personal-form" noValidate>
      <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-2">
        {field("fatherName")}
        {field("motherName")}
        {field("dateOfBirth", { type: "date" })}
        {select("gender", GENDERS, (o) => t(`genders.${o}`))}
        {select("religion", RELIGIONS, (o) => t(`religions.${o}`))}
        {select("bloodGroup", BLOOD_GROUPS, (o) => BLOOD_LABEL[o])}
        {select("maritalStatus", MARITAL, (o) => t(`marital.${o}`))}
        {field("nid", { inputMode: "numeric", placeholder: t("nidHint") })}
        {field("tin", { inputMode: "numeric", placeholder: t("tinHint") })}
      </div>
      {footer()}
    </form>
  );
}

/** `self`: the staff member's own request (T11.5) — also their mobile (their login) and e-mail. */
export function ContactForm({ action, initial, self = false, submitLabel }: { action: Action; initial: Values; self?: boolean; submitLabel?: string }) {
  const { state, formAction, field, footer } = useProfileForm(action, initial);
  return (
    <form action={formAction} className="space-y-4" id="contact-form" noValidate>
      <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-3">
        {self && field("phone", { inputMode: "tel", placeholder: "01XXXXXXXXX" })}
        {self && field("email", { type: "email" })}
        {self && <span className="hidden sm:block" />}
        {field("emergencyName")}
        {field("emergencyRelation")}
        {field("emergencyPhone", { inputMode: "tel", placeholder: "01XXXXXXXXX" })}
      </div>
      {footer(submitLabel)}
    </form>
  );
}

/** Both addresses, picked from the country's list (or written by hand), like a student's. */
export function AddressForm({ action, initial, submitLabel }: { action: Action; initial: Values; submitLabel?: string }) {
  const { t, state, formAction, v, footer, errorLine } = useProfileForm(action, initial);
  const [same, setSame] = useState(v.sameAddress === "on");
  const errors = state.errors ?? {};
  const side = (k: "present" | "permanent") => {
    const picked = !!v[`${k}.division`];
    const text = v[`${k}Address`] ?? "";
    return (
      <div className="space-y-3" data-address={k}>
        <p className="text-sm font-medium">{t(`f.${k}Address`)}</p>
        <PlacePick side={k} values={v} errors={errors} look={placeLook} />
        <details open={!picked && !!text} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">{t(picked ? "addressLineAuto" : "addressByHand")}</summary>
          <Textarea name={`${k}Address`} defaultValue={picked ? "" : text} maxLength={300} className="mt-2" placeholder={t("addressByHandHint")} />
        </details>
        {errorLine(`${k}Address`)}
      </div>
    );
  };
  return (
    <form action={formAction} className="space-y-4" id="address-form" noValidate>
      <div key={state.at ?? 0} className="space-y-5">
        {side("present")}
        <Label className="flex items-center gap-2 font-normal">
          <input type="checkbox" name="sameAddress" defaultChecked={same} onChange={(e) => setSame(e.target.checked)} className="size-4 accent-primary" />
          {t("sameAddress")}
        </Label>
        {!same && side("permanent")}
      </div>
      {footer(submitLabel)}
    </form>
  );
}

export function JobForm({ action, initial, teacher, subjects }: { action: Action; initial: Values; teacher: boolean; subjects: { id: number; label: string }[] }) {
  const { t, state, formAction, v, field, select, footer } = useProfileForm(action, initial);
  return (
    <form action={formAction} className="space-y-4" id="job-form" noValidate>
      <div key={state.at ?? 0} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {select("employmentType", EMPLOYMENT, (o) => t(`employment.${o}`))}
          {field("firstJoiningDate", { type: "date" })}
          <div className="space-y-1.5">
            {field("retirementDate", { type: "date" })}
            <p className="text-xs text-muted-foreground">{t("retirementHint")}</p>
          </div>
        </div>
        {teacher && (
          <fieldset className="space-y-4 border-t pt-4" id="teacher-fields">
            <legend className="text-sm font-semibold">{t("teacherOnly")}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {select("mainSubjectId", subjects.map((s) => String(s.id)), (o) => subjects.find((s) => String(s.id) === o)?.label ?? o)}
              <div className="space-y-1.5">
                <Label className="flex h-full items-center gap-2 pt-6 font-normal">
                  <input type="checkbox" name="mpo" defaultChecked={v.mpo === "on"} className="size-4 accent-primary" />
                  {t("f.mpo")}
                </Label>
              </div>
              {field("mpoDate", { type: "date" })}
              {field("ntrcaRegNo", { placeholder: t("ntrcaHint") })}
              {field("ntrcaYear", { inputMode: "numeric", maxLength: 4 })}
              {field("ntrcaSubject")}
            </div>
          </fieldset>
        )}
      </div>
      {footer()}
    </form>
  );
}

/** The salary account: the whole number is never sent to the page, only its last 4 (and on request). */
export function BankForm({ action, reveal, initial, masked }: { action: Action; reveal: () => Promise<ProfileState>; initial: Values; masked: string | null }) {
  const { t, state, formAction, field, footer, errorLine } = useProfileForm(action, initial);
  const [shown, showAction, showing] = useActionState<ProfileState>(() => reveal(), {});
  return (
    <div className="space-y-4">
      <form action={formAction} className="space-y-4" id="bank-form" noValidate>
        <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-2">
          {field("bankName", { list: "bank-names" })}
          <datalist id="bank-names">
            {["সোনালী ব্যাংক পিএলসি", "জনতা ব্যাংক পিএলসি", "অগ্রণী ব্যাংক পিএলসি", "রূপালী ব্যাংক পিএলসি", "বাংলাদেশ কৃষি ব্যাংক", "ইসলামী ব্যাংক বাংলাদেশ পিএলসি", "ডাচ্-বাংলা ব্যাংক পিএলসি", "ব্র্যাক ব্যাংক পিএলসি"].map((b) => <option key={b} value={b} />)}
          </datalist>
          {field("bankBranch")}
          {field("bankRouting", { inputMode: "numeric", maxLength: 11 })}
          {field("bankAccountName")}
          <div className="space-y-1.5">
            <Label htmlFor="p-bankAccountNo">{t("f.bankAccountNo")}</Label>
            <Input id="p-bankAccountNo" name="bankAccountNo" inputMode="numeric" autoComplete="off" placeholder={masked ? t("accountKept", { masked }) : ""} aria-invalid={!!state.errors?.bankAccountNo} />
            {errorLine("bankAccountNo")}
            {masked && (
              <Label className="flex items-center gap-2 text-xs font-normal">
                <input type="checkbox" name="clearAccount" className="size-4 accent-primary" />{t("clearAccount")}
              </Label>
            )}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("bankHint")}</p>
        {footer()}
      </form>
      {masked && (
        <form action={showAction} className="flex flex-wrap items-center gap-3 border-t pt-4">
          <Button type="submit" size="sm" variant="outline" disabled={showing} id="bank-reveal"><Eye className="size-4" />{t("reveal")}</Button>
          {shown.account && <span className="font-mono text-sm" id="bank-account">{shown.account}</span>}
          <span className="text-xs text-muted-foreground">{t("revealHint")}</span>
        </form>
      )}
    </div>
  );
}

// ── Rows ───────────────────────────────────────────────────────────────

export type RowKind = "education" | "training" | "experience";
export type Row = { id: number; values: Values; text: string; sub: string; edit: Action; remove: () => Promise<ProfileState> };

/** One row's form (adding when `rowId` is 0). */
function RowForm({ kind, action, initial, onDone, ask }: { kind: RowKind; action: Action; initial: Values; onDone?: () => void; ask?: boolean }) {
  const { t, state, formAction, v, field, select, footer } = useProfileForm(async (p, f) => {
    const r = await action(p, f);
    if (!r.errors) onDone?.();
    return r;
  }, initial);
  const [kindOf, setKind] = useState(v.resultKind ?? "");
  return (
    <form action={formAction} className="space-y-3 rounded-md border p-3" data-row-form={kind} noValidate>
      <div key={state.at ?? 0} className="grid gap-3 sm:grid-cols-3">
        {kind === "education" && (
          <>
            {field("exam", { list: "exam-names" })}
            <datalist id="exam-names">{EXAM_NAMES.map((e) => <option key={e} value={e} />)}</datalist>
            {field("institution", { placeholder: t("institutionHint") })}
            {field("subject")}
            {field("year", { inputMode: "numeric", maxLength: 4 })}
            <div className="space-y-1.5">
              <Label htmlFor={`p-resultKind`}>{t("f.resultKind")}</Label>
              <select id="p-resultKind" name="resultKind" defaultValue={v.resultKind ?? ""} onChange={(e) => setKind(e.target.value)} className={selectClass}>
                <option value="">{t("pick")}</option>
                {RESULT_KINDS.map((o) => <option key={o} value={o}>{t(`resultKinds.${o}`)}</option>)}
              </select>
            </div>
            {field("result", { placeholder: kindOf === "DIVISION" || kindOf === "CLASS" ? "১ / ২ / ৩" : kindOf === "GPA" ? "৫.০০" : kindOf === "CGPA" ? "৩.৫০" : "" })}
            {kindOf === "CGPA" && select("outOf", ["4", "5"], (o) => t("outOfN", { n: Number(o) }))}
          </>
        )}
        {kind === "training" && (
          <>
            {field("title")}
            {field("organizer", { placeholder: t("organizerHint") })}
            {field("days", { inputMode: "numeric" })}
            {field("fromDate", { type: "date" })}
            {field("toDate", { type: "date" })}
          </>
        )}
        {kind === "experience" && (
          <>
            {field("institution")}
            {field("designation")}
            {field("fromDate", { type: "date" })}
            {field("toDate", { type: "date" })}
          </>
        )}
      </div>
      {footer(ask ? t("ask") : initial.exam || initial.title || initial.institution ? t("save") : t("add"))}
    </form>
  );
}

/** A list of rows: each with "change" and "remove", and a form to add one more. */
/** `ask`: the staff member's own page (T11.5) — each save or removal is a request to the office. */
export function RowsEditor({ kind, rows, addAction, ask = false }: { kind: RowKind; rows: Row[]; addAction: Action; ask?: boolean }) {
  const t = useTranslations("staffProfile");
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(rows.length === 0);
  return (
    <div className="space-y-3" data-rows={kind}>
      {rows.length === 0 && !adding && <p className="text-sm text-muted-foreground">{t(`none.${kind}`)}</p>}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="rounded-md border p-3" data-row={r.id}>
            {editing === r.id ? (
              <RowForm kind={kind} action={r.edit} initial={r.values} onDone={() => setEditing(null)} ask={ask} />
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{r.text}</p>
                  <p className="text-sm text-muted-foreground">{r.sub}</p>
                </div>
                <div className="flex gap-1">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(r.id)} aria-label={t("change")}><Pencil className="size-4" /></Button>
                  <RemoveButton action={r.remove} ask={ask} />
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {adding ? (
        <RowForm kind={kind} action={addAction} initial={{}} ask={ask} />
      ) : (
        <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)} id={`add-${kind}`}><Plus className="size-4" />{t(`addRow.${kind}`)}</Button>
      )}
    </div>
  );
}

function RemoveButton({ action, ask }: { action: () => Promise<ProfileState>; ask?: boolean }) {
  const t = useTranslations("staffProfile");
  const te = useTranslations("staffProfile.errors");
  const [sure, setSure] = useState(false);
  const [state, formAction, pending] = useActionState<ProfileState>(() => action(), {});
  if (state.saved === "requested") return <span role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{t("requested")}</span>;
  return sure ? (
    <form action={formAction} className="flex items-center gap-1">
      {state.errors?.form && <span role="alert" className="text-xs text-destructive">{te(state.errors.form)}</span>}
      <Button type="submit" size="sm" variant="destructive" disabled={pending}>{t(ask ? "askRemove" : "removeSure")}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setSure(false)}>{t("cancel")}</Button>
    </form>
  ) : (
    <Button type="button" size="sm" variant="ghost" onClick={() => setSure(true)} aria-label={t("remove")}><Trash2 className="size-4" /></Button>
  );
}
