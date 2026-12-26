"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { StaffFormState } from "@/server/staff/staff-actions";
import { DESIGNATIONS } from "@/server/staff/staff-schema";

type Props = {
  action: (prev: StaffFormState, formData: FormData) => Promise<StaffFormState>;
  initial?: Record<string, string>;
  submitLabel: string;
  /** T2.17 (new staff): a second button, "save and add another" — the form stays, empty. */
  anotherLabel?: string;
};

export function StaffForm({ action, initial = {}, submitLabel, anotherLabel }: Props) {
  const t = useTranslations("staffForm");
  const te = useTranslations("staffErrors");
  const [state, formAction, pending] = useActionState(action, {});
  const values = state.values ?? initial;
  const errors = state.errors ?? {};

  const field = (name: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-2">
      <Label htmlFor={`s-${name}`}>{t(name)}</Label>
      <Input id={`s-${name}`} name={name} defaultValue={values[name] ?? ""} aria-invalid={!!errors[name]} {...props} />
      {errors[name] && (
        <p id={`s-${name}-error`} role="alert" className="text-sm text-destructive">
          {te(errors[name].split(":")[0], { name: errors[name].split(":")[1] ?? "" })}
        </p>
      )}
    </div>
  );

  return (
    // after "save and add another" the form starts again, empty (key: a new form each time)
    <form action={formAction} className="space-y-4" noValidate key={state.added ? state.at : "form"}>
      {state.added && (
        <p id="s-added" role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-emerald-600/40 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          <CheckCircle2 className="size-4 shrink-0" />
          {t("added", { name: state.added.name })}
          <Link href={`/admin/staff/${state.added.id}#login`} className="font-medium underline underline-offset-2">{t("addedLogin")}</Link>
        </p>
      )}
      <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-2">
        {field("nameBn")}
        {field("nameEn", { autoCapitalize: "words" })}
        {field("designation", { list: "designations", placeholder: t("designationHint") })}
        <datalist id="designations">
          {DESIGNATIONS.map((d) => (
            <option key={d} value={t(`designations.${d}`)} />
          ))}
        </datalist>
        {field("phone", { inputMode: "tel", placeholder: "01XXXXXXXXX" })}
        {field("email", { type: "email", inputMode: "email" })}
        {field("joiningDate", { type: "date" })}
        {field("qualification", { placeholder: t("qualificationHint") })}
        {field("indexNo", { inputMode: "numeric" })}
        {field("grade", { maxLength: 20, placeholder: t("gradeHint") })}
      </div>
      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {te(errors.form)}
        </p>
      )}
      {state.saved && (
        <p id="s-saved" role="status" className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
          {t(state.saved)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="then" value="list" disabled={pending} id="s-save">
          {pending ? t("saving") : submitLabel}
        </Button>
        {anotherLabel && (
          <Button type="submit" name="then" value="another" variant="outline" disabled={pending} id="s-save-another">
            {anotherLabel}
          </Button>
        )}
      </div>
    </form>
  );
}
