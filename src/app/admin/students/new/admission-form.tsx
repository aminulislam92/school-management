"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { admitStudentAction, lookupGuardianAction, type AdmissionFormState, type GuardianLookup } from "@/server/students/admission-actions";
import { MAX_GUARDIANS, RELATIONS } from "@/server/students/admission-schema";
import type { AdmissionOptions } from "@/server/students/admission";
import { StudentPhoto } from "../_components/student-photo";
import { EnrollmentPart, ErrorText, FieldError, one, selectClass, StudentPart, WarningText, type Values } from "../_components/student-fields";

/** `application`: admitting a child chosen online (T6.11); `initial` is filled from it. */
export function AdmissionForm({ options, today, initial, application }: { options: AdmissionOptions; today: string; initial?: Values; application?: { id: number; appNo: string; back: string; gone?: boolean } }) {
  const t = useTranslations("admissionForm");
  const [state, formAction, pending] = useActionState<AdmissionFormState, FormData>(admitStudentAction, {});
  if (state.created) return <Created created={state.created} back={application?.back} />;
  if (application?.gone) return <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100" id="application-gone">{t("applicationGone")}</p>;

  const values: Values = state.values ?? initial ?? { "student.admissionDate": today, primaryGuardian: "0", "guardians.0.relation": "FATHER", "guardians.1.relation": "MOTHER" };
  const errors = state.errors ?? {};
  return (
    <form action={formAction} className="max-w-4xl space-y-6" noValidate>
      {application && (
        <>
          <input type="hidden" name="applicationId" value={application.id} />
          <p className="rounded-md border border-sky-500/40 bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-100" id="from-application">{t("fromApplication", { appNo: application.appNo })}</p>
        </>
      )}
      {/* New key after every result: fresh fields with the right values (React resets the form after an action). */}
      <div key={state.at ?? 0} className="space-y-6">
        <EnrollmentPart options={options} values={values} errors={errors} />
        <StudentPart values={values} errors={errors} />
        <GuardiansPart values={values} errors={errors} />
      </div>

      {errors.form && (
        <p id="form-error" role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          <ErrorText code={errors.form} />
        </p>
      )}
      {Object.keys(errors).length > 0 && !errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {t("fixErrors")}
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
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? t("saving") : t("admit")}
      </Button>
    </form>
  );
}

// ── 3. Guardians ──────────────────────────────────────────────────────

function GuardiansPart({ values, errors }: { values: Values; errors: Record<string, string> }) {
  const t = useTranslations("admissionForm");
  const used = [0, 1, 2].filter((i) => one(values[`guardians.${i}.name`]) || one(values[`guardians.${i}.phone`])).length;
  const [rows, setRows] = useState(Math.max(2, used));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("guardiansTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("guardiansHint")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {Array.from({ length: rows }, (_, i) => (
          <GuardianRow key={i} i={i} values={values} errors={errors} />
        ))}
        {errors.guardians && (
          <p id="guardians-error" className="text-sm text-destructive">
            <ErrorText code={errors.guardians} />
          </p>
        )}
        {rows < MAX_GUARDIANS && (
          <Button type="button" variant="outline" size="sm" onClick={() => setRows(rows + 1)}>
            {t("addGuardian")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function GuardianRow({ i, values, errors }: { i: number; values: Values; errors: Record<string, string> }) {
  const t = useTranslations("admissionForm");
  const field = (k: string) => `guardians.${i}.${k}`;
  const phoneRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<GuardianLookup | null>(null);
  const [looking, startLooking] = useTransition();

  const lookup = () =>
    startLooking(async () => {
      const r = await lookupGuardianAction(phoneRef.current?.value ?? "");
      setFound(r);
      if (r.found && nameRef.current && !nameRef.current.value) nameRef.current.value = r.name;
    });

  return (
    <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-[8rem_1fr_1fr] lg:grid-cols-[8rem_12rem_1fr_9rem_9rem_auto]" data-guardian={i}>
      <div className="space-y-1">
        <Label htmlFor={field("relation")}>{t("relation")}</Label>
        <select id={field("relation")} name={field("relation")} defaultValue={one(values[field("relation")]) || "OTHER"} className={selectClass}>
          {RELATIONS.map((r) => (
            <option key={r} value={r}>
              {t(`relations.${r}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={field("phone")}>{t("phone")}</Label>
        <div className="flex gap-1">
          <Input ref={phoneRef} id={field("phone")} name={field("phone")} inputMode="tel" placeholder="01XXXXXXXXX" defaultValue={one(values[field("phone")])} aria-invalid={!!errors[field("phone")]} />
          <Button type="button" variant="outline" size="icon" onClick={lookup} disabled={looking} aria-label={t("lookup")} title={t("lookup")}>
            <Search className="size-4" />
          </Button>
        </div>
        <FieldError errors={errors} name={field("phone")} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={field("name")}>{t("guardianName")}</Label>
        <Input ref={nameRef} id={field("name")} name={field("name")} defaultValue={one(values[field("name")])} aria-invalid={!!errors[field("name")]} />
        <FieldError errors={errors} name={field("name")} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={field("nid")}>{t("nid")}</Label>
        <Input id={field("nid")} name={field("nid")} inputMode="numeric" defaultValue={one(values[field("nid")])} aria-invalid={!!errors[field("nid")]} />
        <FieldError errors={errors} name={field("nid")} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={field("occupation")}>{t("occupation")}</Label>
        <Input id={field("occupation")} name={field("occupation")} defaultValue={one(values[field("occupation")])} />
      </div>
      <label className="flex items-center gap-1.5 self-end pb-1.5 text-sm whitespace-nowrap">
        <input type="radio" name="primaryGuardian" value={i} defaultChecked={one(values.primaryGuardian) === String(i)} className="size-4 accent-primary" />
        {t("primary")}
      </label>
      {found && (
        <p id={`guardian-${i}-found`} className="text-sm sm:col-span-full">
          {found.found ? (
            <span className="text-emerald-700 dark:text-emerald-400">
              {t("foundGuardian", { name: found.name, children: found.children.map((c) => `${c.nameBn} (${c.studentCode})`).join(", ") || "—" })}
            </span>
          ) : found.badPhone ? (
            <span className="text-destructive">
              <ErrorText code="phone" />
            </span>
          ) : (
            <span className="text-muted-foreground">{t("newGuardian")}</span>
          )}
        </p>
      )}
    </div>
  );
}

// ── Done ──────────────────────────────────────────────────────────────

function Created({ created, back }: { created: NonNullable<AdmissionFormState["created"]>; back?: string }) {
  const t = useTranslations("admissionForm");
  return (
    <Card className="max-w-lg border-emerald-600/40">
      <CardHeader>
        <CardTitle id="admitted">{t("admitted", { name: created.name })}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{t("studentId")}</p>
        <p id="student-code" className="font-mono text-3xl font-semibold tracking-wider">
          {created.studentCode}
        </p>
        <StudentPhoto studentId={created.studentId} name={created.name} url={null} />
        <div className="flex flex-wrap gap-2">
          {/* A full page load on purpose: a clean, empty form. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- see above */}
          <a href="/admin/students/new" className={buttonVariants()}>
            {t("another")}
          </a>
          <Link href="/admin/students" className={buttonVariants({ variant: "outline" })}>
            {t("list")}
          </Link>
          {back && (
            <Link href={back} className={buttonVariants({ variant: "outline" })} id="back-to-selection">
              {t("backToSelection")}
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
