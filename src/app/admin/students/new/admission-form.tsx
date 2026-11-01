"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { admitStudentAction, lookupGuardianAction, type AdmissionFormState, type GuardianLookup } from "@/server/students/admission-actions";
import { BLOOD_GROUPS, GENDERS, MAX_GUARDIANS, RELATIONS, RELIGIONS } from "@/server/students/admission-schema";
import type { AdmissionOptions } from "@/server/students/admission";
import { StudentPhoto } from "../_components/student-photo";

type Values = Record<string, string | string[]>;
const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function AdmissionForm({ options, today }: { options: AdmissionOptions; today: string }) {
  const t = useTranslations("admissionForm");
  const [state, formAction, pending] = useActionState<AdmissionFormState, FormData>(admitStudentAction, {});
  if (state.created) return <Created created={state.created} />;

  const values: Values = state.values ?? { "student.admissionDate": today, primaryGuardian: "0", "guardians.0.relation": "FATHER", "guardians.1.relation": "MOTHER" };
  const errors = state.errors ?? {};
  return (
    <form action={formAction} className="max-w-4xl space-y-6" noValidate>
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

// ── Pieces ─────────────────────────────────────────────────────────────

function ErrorText({ code }: { code: string }) {
  const t = useTranslations("admission.errors");
  const [key, arg] = code.split(":");
  return <>{t(key, { n: arg ?? "", code: arg ?? "" })}</>;
}

function WarningText({ code }: { code: string }) {
  const t = useTranslations("admission.warnings");
  return <>{t(code)}</>;
}

function FieldError({ errors, name }: { errors: Record<string, string>; name: string }) {
  if (!errors[name]) return null;
  return (
    <p id={`${name}-error`} className="text-sm text-destructive">
      <ErrorText code={errors[name]} />
    </p>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function TextField({ name, label, values, errors, ...props }: { name: string; label: string; values: Values; errors: Record<string, string> } & React.ComponentProps<typeof Input>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} defaultValue={one(values[name])} aria-invalid={!!errors[name]} {...props} />
      <FieldError errors={errors} name={name} />
    </div>
  );
}

function SelectField({ name, label, values, errors, choices, empty, ...props }: { name: string; label: string; values: Values; errors: Record<string, string>; choices: { value: string | number; label: string }[]; empty?: string } & React.ComponentProps<"select">) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <select id={name} name={name} defaultValue={one(values[name])} className={selectClass} aria-invalid={!!errors[name]} {...props}>
        {empty !== undefined && <option value="">{empty}</option>}
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      <FieldError errors={errors} name={name} />
    </div>
  );
}

// ── 1. Class, section, roll, group, electives ─────────────────────────

function EnrollmentPart({ options, values, errors }: { options: AdmissionOptions; values: Values; errors: Record<string, string> }) {
  const t = useTranslations("admissionForm");
  const tv = useTranslations("sectionsPage");
  const bn = useLocale() === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);

  // The class isn't sent; it only narrows the sections. Start from the section that was picked.
  const firstSection = options.sections.find((s) => String(s.id) === one(values["enrollment.sectionId"]));
  const [classId, setClassId] = useState(String(firstSection?.classId ?? options.classes[0]?.id ?? ""));
  const cls = options.classes.find((c) => String(c.id) === classId);
  const sections = options.sections.filter((s) => String(s.classId) === classId);
  const [sectionId, setSectionId] = useState(firstSection && String(firstSection.classId) === classId ? String(firstSection.id) : String(sections[0]?.id ?? ""));
  const section = sections.find((s) => String(s.id) === sectionId);

  // College classes use college sessions; the current one comes first.
  const sessionType = cls?.level === "HIGHER_SECONDARY" ? "COLLEGE" : "SCHOOL";
  const sessions = options.sessions.filter((s) => s.type === sessionType);
  const [sessionId, setSessionId] = useState(one(values["enrollment.sessionId"]) || String(sessions[0]?.id ?? ""));
  const sessionOk = sessions.some((s) => String(s.id) === sessionId) ? sessionId : String(sessions[0]?.id ?? "");

  const [groupId, setGroupId] = useState(one(values["enrollment.groupId"]));
  const effectiveGroup = section?.groupId ? String(section.groupId) : groupId;
  const electives = options.electives.filter((e) => String(e.classId) === classId && (e.groupId === null || String(e.groupId) === effectiveGroup));
  const [checked, setChecked] = useState<string[]>(Array.isArray(values["enrollment.electiveSubjectIds"]) ? values["enrollment.electiveSubjectIds"] : []);
  const takenElectives = electives.filter((e) => checked.includes(String(e.id)));
  const nextRoll = (options.maxRolls[`${sessionOk}:${sectionId}`] ?? 0) + 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("enrollmentTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-2">
          <Label htmlFor="classId">{t("class")}</Label>
          <select id="classId" defaultValue={classId} onChange={(e) => { setClassId(e.target.value); setSectionId(String(options.sections.find((s) => String(s.classId) === e.target.value)?.id ?? "")); setChecked([]); }} className={selectClass}>
            {options.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {name(c)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="enrollment.sectionId">{t("section")}</Label>
          {/* key: a new class shows its own sections, starting with the first */}
          <select key={classId} id="enrollment.sectionId" name="enrollment.sectionId" defaultValue={sectionId} onChange={(e) => setSectionId(e.target.value)} className={selectClass} aria-invalid={!!errors["enrollment.sectionId"]}>
            {sections.length === 0 && <option value="">{t("noSections")}</option>}
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {tv(`versions.${s.version}`)} · {tv(`shifts.${s.shift}`)}
              </option>
            ))}
          </select>
          <FieldError errors={errors} name="enrollment.sectionId" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="enrollment.sessionId">{t("session")}</Label>
          <select key={sessionType} id="enrollment.sessionId" name="enrollment.sessionId" defaultValue={sessionOk} onChange={(e) => setSessionId(e.target.value)} className={selectClass} aria-invalid={!!errors["enrollment.sessionId"]}>
            {sessions.length === 0 && <option value="">{t("noSession")}</option>}
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.isCurrent ? ` (${t("current")})` : ""}
              </option>
            ))}
          </select>
          <FieldError errors={errors} name="enrollment.sessionId" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="enrollment.roll">{t("roll")}</Label>
          <Input key={`${sessionOk}:${sectionId}`} id="enrollment.roll" name="enrollment.roll" inputMode="numeric" defaultValue={one(values["enrollment.roll"]) || String(nextRoll)} aria-invalid={!!errors["enrollment.roll"]} />
          <FieldError errors={errors} name="enrollment.roll" />
        </div>

        {cls?.hasGroups ? (
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="enrollment.groupId">{t("group")}</Label>
            {section?.groupId ? (
              <>
                {/* A group section fixes the group. */}
                <input type="hidden" name="enrollment.groupId" value={section.groupId} />
                <p className="text-sm">{name(options.groups.find((g) => g.id === section.groupId) ?? { nameBn: "—", nameEn: "—" })}</p>
              </>
            ) : (
              <select id="enrollment.groupId" name="enrollment.groupId" defaultValue={groupId} onChange={(e) => { setGroupId(e.target.value); setChecked([]); }} className={selectClass} aria-invalid={!!errors["enrollment.groupId"]}>
                <option value="">{t("pickGroup")}</option>
                {options.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {name(g)}
                  </option>
                ))}
              </select>
            )}
            <FieldError errors={errors} name="enrollment.groupId" />
          </div>
        ) : (
          <input type="hidden" name="enrollment.groupId" value="" />
        )}

        {electives.length > 0 && (
          <fieldset className="space-y-2 sm:col-span-2 lg:col-span-4">
            <legend className="text-sm font-medium">{t("electives")}</legend>
            <p className="text-xs text-muted-foreground">{t("electivesHint")}</p>
            <div className="flex flex-wrap gap-2">
              {electives.map((e) => (
                <label key={e.id} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
                  <input
                    type="checkbox"
                    name="enrollment.electiveSubjectIds"
                    value={e.id}
                    defaultChecked={checked.includes(String(e.id))}
                    onChange={(ev) => setChecked((c) => (ev.target.checked ? [...c, String(e.id)] : c.filter((x) => x !== String(e.id))))}
                    className="size-4 accent-primary"
                  />
                  <span className="font-mono text-xs text-muted-foreground">{e.code}</span> {name(e)}
                </label>
              ))}
            </div>
            <FieldError errors={errors} name="enrollment.electiveSubjectIds" />
            {takenElectives.length > 0 && (
              // key: the list of choices changes with the ticks above
              <div key={takenElectives.map((e) => e.id).join(",")} className="flex flex-wrap items-center gap-3 pt-1 text-sm">
                <span className="font-medium">{t("fourth")}</span>
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="enrollment.optionalSubjectId" value="" defaultChecked={!takenElectives.some((e) => String(e.id) === one(values["enrollment.optionalSubjectId"]))} className="size-4 accent-primary" />
                  {t("noFourth")}
                </label>
                {takenElectives.map((e) => (
                  <label key={e.id} className="flex items-center gap-1.5">
                    <input type="radio" name="enrollment.optionalSubjectId" value={e.id} defaultChecked={String(e.id) === one(values["enrollment.optionalSubjectId"])} className="size-4 accent-primary" />
                    {name(e)}
                  </label>
                ))}
              </div>
            )}
            <FieldError errors={errors} name="enrollment.optionalSubjectId" />
          </fieldset>
        )}
      </CardContent>
    </Card>
  );
}

// ── 2. The student ────────────────────────────────────────────────────

function StudentPart({ values, errors }: { values: Values; errors: Record<string, string> }) {
  const t = useTranslations("admissionForm");
  const [same, setSame] = useState(one(values["student.sameAddress"]) === "on");
  const p = { values, errors };
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("studentTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <TextField name="student.nameBn" label={t("nameBn")} {...p} />
        <TextField name="student.nameEn" label={t("nameEn")} autoCapitalize="words" {...p} />
        <TextField name="student.dateOfBirth" label={t("dateOfBirth")} type="date" {...p} />
        <TextField name="student.birthRegNo" label={t("birthRegNo")} inputMode="numeric" placeholder={t("birthRegNoPlaceholder")} {...p} />
        <div className="grid grid-cols-3 gap-3 sm:col-span-2">
          <SelectField name="student.gender" label={t("gender")} empty={t("pick")} choices={GENDERS.map((g) => ({ value: g, label: t(`genders.${g}`) }))} {...p} />
          <SelectField name="student.religion" label={t("religion")} empty={t("pick")} choices={RELIGIONS.map((r) => ({ value: r, label: t(`religions.${r}`) }))} {...p} />
          <SelectField name="student.bloodGroup" label={t("bloodGroup")} empty={t("unknown")} choices={BLOOD_GROUPS.map((b) => ({ value: b, label: b.replace("_POS", "+").replace("_NEG", "−") }))} {...p} />
        </div>
        <TextField name="student.admissionDate" label={t("admissionDate")} type="date" {...p} />
        <TextField name="student.previousSchool" label={t("previousSchool")} {...p} />
        <div className="space-y-2">
          <Label htmlFor="student.presentAddress">{t("presentAddress")}</Label>
          <Textarea id="student.presentAddress" name="student.presentAddress" defaultValue={one(values["student.presentAddress"])} maxLength={300} />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="student.permanentAddress">{t("permanentAddress")}</Label>
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" id="student.sameAddress" name="student.sameAddress" defaultChecked={same} onChange={(e) => setSame(e.target.checked)} className="size-3.5 accent-primary" />
              {t("sameAddress")}
            </label>
          </div>
          {!same && <Textarea id="student.permanentAddress" name="student.permanentAddress" defaultValue={one(values["student.permanentAddress"])} maxLength={300} />}
        </div>
      </CardContent>
    </Card>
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

function Created({ created }: { created: NonNullable<AdmissionFormState["created"]> }) {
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
        </div>
      </CardContent>
    </Card>
  );
}
