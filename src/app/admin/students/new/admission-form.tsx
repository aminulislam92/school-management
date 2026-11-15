"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, Camera, Check, CheckCircle2, ImageUp, Pencil, Printer, Search, UserRound } from "lucide-react";
import { cn } from "cn";
import { passport } from "@/lib/photo-resize";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { admitStudentAction, lookupGuardianAction, type AdmissionFormState, type GuardianLookup } from "@/server/students/admission-actions";
import { checkAdmissionForm, RELATIONS } from "@/server/students/admission-schema";
import type { AdmissionOptions } from "@/server/students/admission";
import { StudentPhoto } from "../_components/student-photo";
import { PREVIEW, STEPS, stepOfField } from "./steps";
import { AddressPart, EnrollmentPart, ErrorText, FieldError, one, ParentsPart, SelectField, StudentPart, TextField, WarningText, type Values } from "../_components/student-fields";

// The office's admission form, one step at a time: class → student → parents → address →
// a preview of everything, then "admit". Every step stays in the one <form> (the others only
// hidden), so going back and forth keeps what was typed and the server gets it all at once.
// "Next" checks the step with the same rules as the server (admission-schema.ts, no database);
// what only the server can check (roll taken, a union of that upazila …) comes back from the
// save, and the form opens the first step that has a red box.

type Row = { label: string; value: string };
type Preview = { photo: string; parts: { step: number; title: string; rows: Row[] }[] };

/** `application`: admitting a child chosen online (T6.11); `initial` is filled from it. */
export function AdmissionForm({ options, today, initial, application }: { options: AdmissionOptions; today: string; initial?: Values; application?: { id: number; appNo: string; back: string; gone?: boolean; photo?: string | null } }) {
  const t = useTranslations("admissionForm");
  const [state, formAction, pending] = useActionState<AdmissionFormState, FormData>(admitStudentAction, {});
  const form = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  // per step, what "Next" found (replaces the server's errors of that step until the next save)
  const [checked, setChecked] = useState<{ at: number | undefined; by: Record<number, Record<string, string>> }>({ at: undefined, by: {} });
  const [preview, setPreview] = useState<Preview | null>(null);
  const read = useReadPreview(options, application?.photo ?? null);

  // a save came back: open the first step with an error (warnings only: stay on the preview)
  const [seenAt, setSeenAt] = useState(state.at);
  if (state.at !== seenAt) {
    setSeenAt(state.at);
    const wrong = Object.keys(state.errors ?? {}).map(stepOfField);
    setStep(wrong.length ? Math.min(...wrong) : PREVIEW);
  }

  if (state.created) return <Created created={{ ...state.created, photo: state.created.photo ?? application?.photo ?? null }} back={application?.back} />;
  if (application?.gone) return <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100" id="application-gone">{t("applicationGone")}</p>;

  const values: Values = state.values ?? initial ?? { "student.admissionDate": today, guardianWho: "FATHER" };
  const local = checked.at === state.at ? checked.by : {};
  const errors: Record<string, string> = {
    ...Object.fromEntries(Object.entries(state.errors ?? {}).filter(([k]) => !(stepOfField(k) in local))),
    ...Object.assign({}, ...Object.values(local)),
  };
  const stepHasErrors = Object.keys(errors).some((k) => stepOfField(k) === step);

  const go = (to: number) => {
    if (to === PREVIEW && form.current) setPreview(read(form.current));
    setStep(to);
    setReached((r) => Math.max(r, to));
    requestAnimationFrame(() => document.getElementById("admission-steps")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const next = () => {
    if (!form.current) return;
    const r = checkAdmissionForm(new FormData(form.current));
    const mine = r.ok ? {} : Object.fromEntries(Object.entries(r.errors).filter(([k]) => stepOfField(k) === step));
    setChecked({ at: state.at, by: { ...local, [step]: mine } });
    if (Object.keys(mine).length === 0) return go(step + 1);
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(`[data-step="${step}"] [aria-invalid="true"]`)?.focus());
  };

  return (
    <form
      ref={form}
      action={formAction}
      // Enter in a box before the last step means "next", not "admit"
      onSubmit={(e) => { if (step < PREVIEW) { e.preventDefault(); next(); } }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && step < PREVIEW && e.target instanceof HTMLInputElement && e.target.type !== "checkbox" && e.target.type !== "radio") {
          e.preventDefault();
          next();
        }
      }}
      className="max-w-4xl space-y-6"
      noValidate
    >
      {application && (
        <>
          <input type="hidden" name="applicationId" value={application.id} />
          <p className="rounded-md border border-sky-500/40 bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-100" id="from-application">{t("fromApplication", { appNo: application.appNo })}</p>
        </>
      )}
      <Stepper step={step} reached={reached} onPick={go} />

      {/* New key after every result: fresh fields with the right values (React resets the form after an action). */}
      <div key={state.at ?? 0}>
        <div hidden={step !== 0} data-step={0}><EnrollmentPart options={options} values={values} errors={errors} /></div>
        <div hidden={step !== 1} data-step={1}>
          <StudentPart values={values} errors={errors} photo={<PhotoBox value={one(values.photo)} existing={application?.photo} error={errors.photo} />} />
        </div>
        <div hidden={step !== 2} data-step={2}><ParentsPart values={values} errors={errors} guardians={<GuardianChoice values={values} errors={errors} />} /></div>
        <div hidden={step !== 3} data-step={3}><AddressPart values={values} errors={errors} /></div>
      </div>
      {step === PREVIEW && preview && <PreviewCard preview={preview} onEdit={go} />}

      {errors.form && (
        <p id="form-error" role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          <ErrorText code={errors.form} />
        </p>
      )}
      {stepHasErrors && !errors.form && (
        <p role="alert" className="text-sm text-destructive" id="step-errors">
          {t("fixErrors")}
        </p>
      )}
      {step === PREVIEW && state.warnings && state.warnings.length > 0 && (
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
      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        {step > 0 && (
          <Button type="button" variant="outline" size="lg" onClick={() => go(step - 1)} id="step-back">
            <ArrowLeft className="size-4" />
            {t("back")}
          </Button>
        )}
        {step < PREVIEW ? (
          // own keys: React must not turn the clicked "next" button into "admit" during the click
          // (the browser would then submit the form the moment the preview opens)
          <Button key="next" type="button" size="lg" onClick={next} id="step-next" className="ml-auto">
            {t(step === PREVIEW - 1 ? "toPreview" : "next")}
            <ArrowRight className="size-4" />
          </Button>
        ) : (
          <Button key="admit" type="submit" size="lg" disabled={pending} id="admit" className="ml-auto">
            <CheckCircle2 className="size-4" />
            {pending ? t("saving") : t("confirmAdmit")}
          </Button>
        )}
      </div>
    </form>
  );
}

// ── Steps ─────────────────────────────────────────────────────────────

/** The steps as a numbered line: done ones can be opened again; phones show only the current one's name. */
function Stepper({ step, reached, onPick }: { step: number; reached: number; onPick: (to: number) => void }) {
  const t = useTranslations("admissionForm");
  const format = useFormatter();
  return (
    <nav aria-label={t("stepsLabel")} id="admission-steps" className="scroll-mt-20">
      <ol className="flex items-center gap-1 sm:gap-2">
        {STEPS.map((name, i) => {
          const now = i === step;
          const done = i < step || (i <= reached && i !== step);
          return (
            <li key={name} className={cn("flex items-center gap-1 sm:gap-2", i < STEPS.length - 1 && "flex-1")}>
              <button
                type="button"
                disabled={i > reached || now}
                onClick={() => onPick(i)}
                aria-current={now ? "step" : undefined}
                data-step-button={name}
                className="flex items-center gap-2 rounded-md py-1 text-left disabled:cursor-default"
              >
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full border text-sm font-semibold tabular-nums",
                    now ? "border-primary bg-primary text-primary-foreground" : done ? "border-primary text-primary" : "text-muted-foreground",
                  )}
                >
                  {done && !now ? <Check className="size-4" /> : format.number(i + 1)}
                </span>
                <span className={cn("text-sm", now ? "font-semibold" : "hidden text-muted-foreground md:inline")}>{t(`steps.${name}`)}</span>
              </button>
              {i < STEPS.length - 1 && <span className={cn("h-px flex-1", i < reached ? "bg-primary" : "bg-border")} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// ── Preview ───────────────────────────────────────────────────────────

/**
 * What the form holds, as words: the select boxes' shown text (the address lists came from the
 * server), the rest from the form's values and the page's own choices (class, group, subjects).
 */
function useReadPreview(options: AdmissionOptions, applicationPhoto: string | null) {
  const t = useTranslations("admissionForm");
  const bn = useLocale() === "bn";
  const format = useFormatter();
  const name = (x: { nameBn: string; nameEn: string } | undefined) => (x ? (bn ? x.nameBn : x.nameEn) : "");
  const date = (ymd: string) => (/^\d{4}-\d{2}-\d{2}$/.test(ymd) ? format.dateTime(new Date(`${ymd}T00:00:00`), { day: "numeric", month: "long", year: "numeric" }) : ymd);
  return (el: HTMLFormElement): Preview => {
    const f = new FormData(el);
    const v = (k: string) => String(f.get(k) ?? "").trim();
    const shown = (k: string) => {
      const box = el.elements.namedItem(k);
      return box instanceof HTMLSelectElement && box.value ? (box.selectedOptions[0]?.text ?? "") : "";
    };
    const section = options.sections.find((s) => String(s.id) === v("enrollment.sectionId"));
    const cls = options.classes.find((c) => c.id === section?.classId);
    const group = options.groups.find((g) => String(g.id) === v("enrollment.groupId"));
    const taken = f.getAll("enrollment.electiveSubjectIds").map(String);
    const subject = (id: string) => options.electives.find((e) => String(e.id) === id && e.classId === cls?.id);
    const electives = taken.map(subject).filter((e) => !!e);
    const fourth = subject(v("enrollment.optionalSubjectId"));
    const place = (side: "present" | "permanent") => {
      if (!v(`student.${side}.division`)) return v(`student.${side}Address`);
      const office = [v(`student.${side}.postOffice`), v(`student.${side}.postCode`)].filter(Boolean).join(" - ");
      return [v(`student.${side}.village`), office && `${t("postOfficeShort")}: ${office}`, shown(`student.${side}.union`), shown(`student.${side}.upazila`), shown(`student.${side}.district`)].filter(Boolean).join(", ");
    };
    const parent = (who: "father" | "mother"): Row[] => {
      const dead = f.get(`student.${who}Dead`) === "on";
      return [
        { label: t(`${who}Name`), value: [v(`student.${who}Name`), dead ? `(${t("dead")})` : ""].filter(Boolean).join(" ") },
        { label: t("parentNameEn"), value: v(`student.${who}NameEn`) },
        ...(dead ? [] : [{ label: t("parentPhone"), value: v(`student.${who}Phone`) }]),
        { label: t("nid"), value: v(`student.${who}Nid`) },
        { label: t("occupation"), value: v(`student.${who}Occupation`) },
      ];
    };
    const who = v("guardianWho") || "FATHER";
    const box = (prefix: string): Row[] => [
      { label: t("guardianName"), value: [v(`${prefix}.name`), v(`${prefix}.relationLabel`) && `(${v(`${prefix}.relationLabel`)})`].filter(Boolean).join(" ") },
      { label: t("phone"), value: v(`${prefix}.phone`) },
      ...(v(`${prefix}.occupation`) ? [{ label: t("occupation"), value: v(`${prefix}.occupation`) }] : []),
    ];
    const blood = v("student.bloodGroup");
    return {
      photo: v("photo") || applicationPhoto || "",
      parts: [
        {
          step: 0, title: t("enrollmentTitle"), rows: [
            { label: t("class"), value: name(cls) },
            { label: t("section"), value: section?.name ?? "" },
            { label: t("session"), value: shown("enrollment.sessionId") },
            { label: t("roll"), value: v("enrollment.roll") },
            ...(cls?.hasGroups ? [{ label: t("group"), value: name(group) }] : []),
            ...(electives.length ? [{ label: t("electives"), value: electives.map((e) => `${e.code} ${name(e)}`).join(", ") }] : []),
            ...(electives.length ? [{ label: t("fourthSubject"), value: fourth ? `${fourth.code} ${name(fourth)}` : t("noFourth") }] : []),
          ],
        },
        {
          step: 1, title: t("studentTitle"), rows: [
            { label: t("nameBn"), value: v("student.nameBn") },
            { label: t("nameEn"), value: v("student.nameEn") },
            { label: t("dateOfBirth"), value: date(v("student.dateOfBirth")) },
            { label: t("birthRegNo"), value: v("student.birthRegNo") },
            { label: t("gender"), value: v("student.gender") && t(`genders.${v("student.gender")}`) },
            { label: t("religion"), value: v("student.religion") && t(`religions.${v("student.religion")}`) },
            { label: t("bloodGroup"), value: blood ? blood.replace("_POS", "+").replace("_NEG", "−") : t("unknown") },
            { label: t("admissionDate"), value: date(v("student.admissionDate")) },
            { label: t("previousSchool"), value: v("student.previousSchool") },
          ],
        },
        { step: 2, title: t("fatherTitle"), rows: parent("father") },
        { step: 2, title: t("motherTitle"), rows: parent("mother") },
        {
          step: 2, title: t("guardianTitle"), rows: [
            { label: t("guardianWho"), value: t(`guardianWhoOptions.${who}`) },
            ...(who === "OTHER" ? box("other") : []),
            ...(v("extra.name") || v("extra.phone") ? [{ label: t("extraGuardian"), value: [v("extra.name"), v("extra.relationLabel") && `(${v("extra.relationLabel")})`, v("extra.phone")].filter(Boolean).join(" ") }] : []),
          ],
        },
        {
          step: 3, title: t("addressTitle"), rows: [
            { label: t("presentAddress"), value: place("present") },
            { label: t("permanentAddress"), value: f.get("student.sameAddress") === "on" ? t("sameAddress") : place("permanent") },
          ],
        },
      ],
    };
  };
}

function PreviewCard({ preview, onEdit }: { preview: Preview; onEdit: (step: number) => void }) {
  const t = useTranslations("admissionForm");
  return (
    <Card id="admission-preview">
      <CardHeader>
        <CardTitle>{t("previewTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("previewHint")}</p>
      </CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-[1fr_9rem]">
        <div className="space-y-5">
          {preview.parts.map((part) => (
            <section key={part.title} className="space-y-2" data-preview={part.title}>
              <div className="flex items-center justify-between gap-2 border-b pb-1">
                <h3 className="text-sm font-semibold">{part.title}</h3>
                <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(part.step)} data-edit-step={part.step}>
                  <Pencil className="size-3.5" />
                  {t("change")}
                </Button>
              </div>
              <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[11rem_1fr]">
                {part.rows.map((r) => (
                  <div key={r.label} className="contents">
                    <dt className="text-muted-foreground">{r.label}</dt>
                    <dd className={cn("min-w-0 break-words", !r.value && "text-muted-foreground")}>{r.value || "—"}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <div className="order-first flex flex-col items-center gap-2 md:order-none">
          <div className="grid h-40 w-30 place-items-center overflow-hidden rounded-md border bg-muted/40">
            {preview.photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- a picture made in this browser / the application's
              <img src={preview.photo} alt={t("photo")} className="size-full object-cover" />
            ) : (
              <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground"><UserRound className="size-8" />{t("noPhoto")}</span>
            )}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(1)}>{t("change")}</Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Photo ─────────────────────────────────────────────────────────────

/**
 * The photo while admitting: chosen or taken with the camera, cut to passport shape and made
 * small in the browser (lib/photo-resize.ts), sent with the form as `photo`. `existing`: the
 * application's photo (admitting a child chosen online) — kept unless another is picked.
 */
function PhotoBox({ value, existing, error }: { value: string; existing?: string | null; error?: string }) {
  const t = useTranslations("admissionForm");
  const [photo, setPhoto] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const take = async (file: File | undefined) => {
    if (!file) return;
    const url = file.type.startsWith("image/") ? await passport(file) : null;
    setProblem(url ? null : t("photoUnreadable"));
    if (url) setPhoto(url);
  };
  const shown = photo || existing;
  return (
    <div className="flex flex-col items-center gap-2" data-photo-box>
      <div className="grid h-44 w-33 place-items-center overflow-hidden rounded-md border-2 border-dashed bg-muted/40">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- a picture made in this browser / the application's
          <img src={shown} alt={t("photo")} className="size-full object-cover" id="admit-photo-preview" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground"><UserRound className="size-9" />{t("noPhoto")}</span>
        )}
      </div>
      <div className="flex gap-1.5">
        <Button type="button" size="sm" variant="secondary" onClick={() => gallery.current?.click()} id="admit-photo-pick"><ImageUp className="size-4" />{t("photoPick")}</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => camera.current?.click()} aria-label={t("photoCamera")} title={t("photoCamera")}><Camera className="size-4" /></Button>
      </div>
      {existing && !photo && <p className="text-center text-xs text-muted-foreground">{t("photoFromApplication")}</p>}
      <p className="text-center text-xs text-muted-foreground">{t("photoHint")}</p>
      {(problem || error) && <p className="text-center text-xs text-destructive" role="alert">{problem ?? <ErrorText code={error!} />}</p>}
      <input ref={gallery} type="file" accept="image/*" hidden id="admit-photo-file" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
      <input type="hidden" name="photo" value={photo} />
    </div>
  );
}

// ── Who is the guardian ───────────────────────────────────────────────

/**
 * Below the parents' boxes: the father, the mother or someone else is the guardian (gets SMS,
 * can log in to the portal). A parent is taken from their own box; the other living parent's
 * mobile, if given, makes them a second guardian. One more guardian can be added.
 */
function GuardianChoice({ values, errors }: { values: Values; errors: Record<string, string> }) {
  const t = useTranslations("admissionForm");
  const [who, setWho] = useState(one(values.guardianWho) || "FATHER");
  const [extra, setExtra] = useState(!!(one(values["extra.phone"]) || one(values["extra.name"])));
  const p = { values, errors };
  const other = (prefix: "other" | "extra") => (
    <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-3" data-guardian-box={prefix}>
      {prefix === "extra" && (
        <SelectField name="extra.relation" label={t("relation")} choices={RELATIONS.map((r) => ({ value: r, label: t(`relations.${r}`) }))} {...p} />
      )}
      <TextField name={`${prefix}.relationLabel`} label={t("relationLabel")} placeholder={t("relationLabelHint")} maxLength={40} {...p} />
      <TextField name={`${prefix}.name`} label={t("guardianName")} {...p} />
      <PhoneLookup name={`${prefix}.phone`} label={t("phone")} values={values} errors={errors} />
      <TextField name={`${prefix}.nid`} label={t("nid")} inputMode="numeric" {...p} />
      <TextField name={`${prefix}.occupation`} label={t("occupation")} list="occupations" autoComplete="off" {...p} />
    </div>
  );
  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3" id="guardian-choice">
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">{t("guardianWho")}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {(["FATHER", "MOTHER", "OTHER"] as const).map((r) => (
            <label key={r} className="flex items-center gap-1.5 text-sm">
              <input type="radio" name="guardianWho" value={r} defaultChecked={who === r} onChange={() => setWho(r)} className="size-4 accent-primary" />
              {t(`guardianWhoOptions.${r}`)}
            </label>
          ))}
        </div>
        <FieldError errors={errors} name="guardianWho" />
      </fieldset>
      {who === "OTHER" ? other("other") : <PhoneLookup name={who === "FATHER" ? "student.fatherPhone" : "student.motherPhone"} label={t("guardianPhoneIs")} values={values} errors={errors} lookupOnly />}
      <p className="text-xs text-muted-foreground">{t("guardianWhoHint")}</p>
      {extra ? other("extra") : (
        <Button type="button" variant="outline" size="sm" onClick={() => setExtra(true)} id="add-extra-guardian">{t("addGuardian")}</Button>
      )}
    </div>
  );
}

/**
 * A guardian's mobile with "search": is this guardian already in the school (a brother's or a
 * sister's)? `lookupOnly`: the box itself is the parent's above — here only the search, reading it.
 */
function PhoneLookup({ name, label, values, errors, lookupOnly = false }: { name: string; label: string; values: Values; errors: Record<string, string>; lookupOnly?: boolean }) {
  const t = useTranslations("admissionForm");
  const [found, setFound] = useState<GuardianLookup | null>(null);
  const [looking, startLooking] = useTransition();
  const lookup = () =>
    startLooking(async () => {
      const box = document.getElementById(name) as HTMLInputElement | null;
      setFound(await lookupGuardianAction(box?.value ?? ""));
    });
  const result = found && (
    <p className="text-sm" data-found={name}>
      {found.found ? (
        <span className="text-emerald-700 dark:text-emerald-400">{t("foundGuardian", { name: found.name, children: found.children.map((c) => `${c.nameBn} (${c.studentCode})`).join(", ") || "—" })}</span>
      ) : found.badPhone ? (
        <span className="text-destructive"><ErrorText code="phone" /></span>
      ) : (
        <span className="text-muted-foreground">{t("newGuardian")}</span>
      )}
    </p>
  );
  if (lookupOnly)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>{label}</span>
        <Button type="button" variant="outline" size="sm" onClick={lookup} disabled={looking} id={`lookup-${name}`}><Search className="size-4" />{t("lookup")}</Button>
        {result}
      </div>
    );
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <div className="flex gap-1">
        <Input id={name} name={name} inputMode="tel" placeholder="01XXXXXXXXX" defaultValue={one(values[name])} aria-invalid={!!errors[name]} />
        <Button type="button" variant="outline" size="icon" onClick={lookup} disabled={looking} aria-label={t("lookup")} title={t("lookup")}><Search className="size-4" /></Button>
      </div>
      <FieldError errors={errors} name={name} />
      {result}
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
        <StudentPhoto studentId={created.studentId} name={created.name} url={created.photo ?? null} />
        <div className="flex flex-wrap gap-2">
          {/* A file, not a page: the admission form with the class, group and subjects, in a new tab. */}
          <a href={`/api/pdf/admission-form/${created.studentId}`} target="_blank" rel="noopener" className={buttonVariants({ variant: "secondary" })} id="print-admission-form">
            <Printer className="size-4" />
            {t("printForm")}
          </a>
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
