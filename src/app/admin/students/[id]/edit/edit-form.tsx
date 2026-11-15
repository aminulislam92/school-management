"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import type { AdmissionOptions } from "@/server/students/admission";
import type { EditFormState } from "@/server/students/edit-actions";
import { AddressPart, EnrollmentPart, ErrorText, ParentsPart, StudentPart, WarningText, type Values } from "../../_components/student-fields";

type Props = {
  studentId: number;
  enrollmentId: number;
  options: AdmissionOptions; // only this enrollment's class and session
  initial: Values;
  action: (prev: EditFormState, formData: FormData) => Promise<EditFormState>;
};

export function EditStudentForm({ studentId, enrollmentId, options, initial, action }: Props) {
  const t = useTranslations("studentEdit");
  const ta = useTranslations("admissionForm");
  const [state, formAction, pending] = useActionState(action, {});
  const values = state.values ?? initial;
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="max-w-4xl space-y-6" noValidate>
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      {/* New key after every result: fresh fields with the right values (React resets the form after an action). */}
      <div key={state.at ?? 0} className="space-y-6">
        <div className="space-y-2">
          <EnrollmentPart options={options} values={values} errors={errors} />
          <p className="text-xs text-muted-foreground">{t("classHint")}</p>
        </div>
        <StudentPart values={values} errors={errors} />
        <ParentsPart values={values} errors={errors} />
        <AddressPart values={values} errors={errors} />
      </div>

      {errors.form && (
        <p id="form-error" role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          <ErrorText code={errors.form} />
        </p>
      )}
      {Object.keys(errors).length > 0 && !errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {ta("fixErrors")}
        </p>
      )}
      {state.warnings && state.warnings.length > 0 && (
        <div id="warnings" className="space-y-2 rounded-md border border-amber-500/50 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <ul className="list-disc pl-5">
            {state.warnings.map((w) => (
              <li key={w}>
                <WarningText code={w} />
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" name="acceptWarnings" className="size-4 accent-primary" />
            {t("acceptWarnings")}
          </label>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? ta("saving") : t("save")}
        </Button>
        <Link href={`/admin/students/${studentId}`} className={buttonVariants({ variant: "ghost", size: "lg" })}>
          {t("cancel")}
        </Link>
      </div>
    </form>
  );
}
