"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NamedFormState } from "@/server/academic/class-actions";
import { addClassSubjectAction, copyClassSubjectsAction, type CopyState, type RuleState, saveElectiveRuleAction, updateClassSubjectAction } from "@/server/academic/class-subject-actions";
import { SUBJECT_TYPES } from "@/server/academic/class-subject-schema";
import { MARKS_MODES } from "@/server/services/exam-rules";
import { PARTS, PRESETS } from "@/server/services/marks-split";

export type SubjectChoice = { id: number; label: string; religion: string | null; isCombined: boolean };
export type GroupChoice = { id: number; name: string };
/** An elective of this class that can be a main subject: what a 4th-only subject may need (Agriculture → Biology). */
export type PartnerChoice = { id: number; label: string; groupId: number | null };
type Values = Record<string, string>;

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

/** Add a subject to a class (no `id`) or edit one row (with `id` + `subjectLabel`). */
export function ClassSubjectForm(props: {
  classId: number;
  hasGroups: boolean;
  canOptional: boolean;
  subjects: SubjectChoice[];
  groups: GroupChoice[];
  initial: Values;
  id?: number;
  subjectLabel?: string;
  subjectReligion?: string | null;
  partners?: PartnerChoice[];
}) {
  const t = useTranslations("classSubjects");
  const [state, formAction, pending] = useActionState<NamedFormState, FormData>(props.id ? updateClassSubjectAction : addClassSubjectAction, {});
  const values = state.values ?? props.initial;
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="classId" value={props.classId} />
      {props.id && <input type="hidden" name="id" value={props.id} />}
      <Fields key={state.at ?? 0} {...props} values={values} errors={errors} />
      {errors.form && (
        <p id="form-error" role="alert" className="text-sm text-destructive">
          {t(`errors.${errors.form}`)}
        </p>
      )}
      {state.saved && (
        <p id="form-saved" role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
          {t("saved")}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending || (!props.id && props.subjects.length === 0)}>
          {pending ? t("saving") : props.id ? t("save") : t("add")}
        </Button>
        {props.id && (
          <Link href={`/admin/academic/class-subjects?class=${props.classId}`} className={buttonVariants({ variant: "outline" })}>
            {t("cancel")}
          </Link>
        )}
      </div>
    </form>
  );
}

function Fields({
  hasGroups,
  canOptional,
  subjects,
  groups,
  values,
  errors,
  id,
  subjectLabel,
  subjectReligion,
  partners = [],
}: {
  hasGroups: boolean;
  canOptional: boolean;
  subjects: SubjectChoice[];
  groups: GroupChoice[];
  values: Values;
  errors: Record<string, string>;
  id?: number;
  subjectLabel?: string;
  subjectReligion?: string | null;
  partners?: PartnerChoice[];
}) {
  const t = useTranslations("classSubjects");
  const [fourthOnly, setFourthOnly] = useState(values.fourthOnly === "on");
  // T9.1: only marks that are needed can count (the select is uncontrolled; this follows it)
  const [marksMode, setMarksMode] = useState(values.marksMode || "REQUIRED");
  const [subjectId, setSubjectId] = useState(values.subjectId ?? "");
  const religion = id ? (subjectReligion ?? null) : (subjects.find((s) => String(s.id) === subjectId)?.religion ?? null);
  // A religion subject is always type RELIGION; others can't be.
  const typeDefault = religion ? "RELIGION" : values.type && values.type !== "RELIGION" ? values.type : "COMPULSORY";
  const [preset, setPreset] = useState<{ n: number; v: Values }>({ n: 0, v: values });
  // the type picked now (the select resets to typeDefault when the subject changes: same key)
  const typeKey = `${subjectId}-${typeDefault}`;
  const [typePick, setTypePick] = useState({ key: typeKey, v: typeDefault });
  const typeNow = typePick.key === typeKey ? typePick.v : typeDefault;

  const error = (name: string) => {
    const code = errors[name];
    if (!code) return null;
    const [key, part] = code.split(":");
    return (
      <p id={`${name}-error`} className="text-sm text-destructive">
        {t(`errors.${key}`, { part: part ? t(`parts.${part}`) : "" })}
      </p>
    );
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="subjectId">{t("subject")}</Label>
        {id ? (
          <>
            <input type="hidden" name="subjectId" value={values.subjectId} />
            <p className="text-sm font-medium">{subjectLabel}</p>
          </>
        ) : (
          <select id="subjectId" name="subjectId" defaultValue={values.subjectId ?? ""} onChange={(e) => setSubjectId(e.target.value)} className={selectClass} aria-invalid={!!errors.subjectId}>
            <option value="">{t("pickSubject")}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        )}
        {error("subjectId")}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="type">{t("type")}</Label>
          {/* key: picking another subject resets the type to what fits it */}
          <select key={`${subjectId}-${typeDefault}`} id="type" name="type" defaultValue={typeDefault} onChange={(e) => setTypePick({ key: typeKey, v: e.target.value })} className={selectClass} aria-invalid={!!errors.type}>
            {SUBJECT_TYPES.filter((ty) => (religion ? ty === "RELIGION" : ty !== "RELIGION") && (ty !== "OPTIONAL" || canOptional)).map((ty) => (
              <option key={ty} value={ty}>
                {t(`types.${ty}`)}
              </option>
            ))}
          </select>
          {error("type")}
        </div>
        {hasGroups ? (
          <div className="space-y-2">
            <Label htmlFor="groupId">{t("group")}</Label>
            <select id="groupId" name="groupId" defaultValue={values.groupId ?? ""} className={selectClass} aria-invalid={!!errors.groupId}>
              <option value="">{t("allGroups")}</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            {error("groupId")}
          </div>
        ) : (
          <input type="hidden" name="groupId" value="" />
        )}
      </div>

      {typeNow === "COMPULSORY" && (
        <div className="space-y-2">
          <Label htmlFor="marksMode">{t("marksMode")}</Label>
          <select id="marksMode" name="marksMode" defaultValue={values.marksMode || "REQUIRED"} onChange={(e) => setMarksMode(e.target.value)} className={selectClass}>
            {MARKS_MODES.map((m) => (
              <option key={m} value={m}>
                {t(`marksModes.${m}`)}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">{t(`marksModeHints.${marksMode}`)}</p>
        </div>
      )}
      {typeNow === "COMPULSORY" && (
        <label className={`flex items-start gap-2 text-sm ${marksMode !== "REQUIRED" ? "opacity-50" : ""}`}>
          {/* a disabled box isn't sent: optional or no marks never count */}
          <input type="checkbox" name="countsInResult" defaultChecked={values.countsInResult !== ""} disabled={marksMode !== "REQUIRED"} className="mt-1" id="counts-in-result" />
          <span>
            {t("countsInResult")}
            <span className="block text-xs text-muted-foreground">{marksMode !== "REQUIRED" ? t("countsNeedsMarks") : t("countsInResultHint")}</span>
          </span>
        </label>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="inRoutine" defaultChecked={values.inRoutine !== ""} className="mt-1" id="in-routine" />
        <span>
          {t("inRoutine")}
          <span className="block text-xs text-muted-foreground">{t("inRoutineHint")}</span>
        </span>
      </label>
      {canOptional && typeNow === "OPTIONAL" && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="fourthOnly" defaultChecked={values.fourthOnly === "on"} onChange={(e) => setFourthOnly(e.target.checked)} className="mt-1" />
          <span>
            {t("fourthOnly")}
            <span className="block text-xs text-muted-foreground">{t("fourthOnlyHint")}</span>
          </span>
        </label>
      )}
      {canOptional && typeNow === "OPTIONAL" && fourthOnly && partners.filter((p) => String(p.id) !== subjectId).length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="fourthNeedsId">{t("fourthNeeds")}</Label>
          <select id="fourthNeedsId" name="fourthNeedsId" defaultValue={values.fourthNeedsId ?? ""} className={selectClass} aria-invalid={!!errors.fourthNeedsId}>
            <option value="">{t("fourthNeedsNone")}</option>
            {partners
              .filter((p) => String(p.id) !== subjectId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
          </select>
          <p className="text-xs text-muted-foreground">{t("fourthNeedsHint")}</p>
          {error("fourthNeedsId")}
        </div>
      )}

      <fieldset className="space-y-2" aria-describedby={errors.marks ? "marks-error" : undefined}>
        <legend className="text-sm font-medium">{t("marks")}</legend>
        <div className="flex flex-wrap gap-1">
          {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((p) => (
            <Button
              key={p}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const v = PRESETS[p];
                setPreset({
                  n: preset.n + 1,
                  v: { writtenFull: String(v.writtenFull), mcqFull: String(v.mcqFull), practicalFull: String(v.practicalFull), writtenPass: "", mcqPass: "", practicalPass: "" },
                });
              }}
            >
              {t(`presets.${p}`)}
            </Button>
          ))}
        </div>
        <div key={preset.n} className="grid grid-cols-[auto_1fr_1fr] items-center gap-x-3 gap-y-2 text-sm">
          <span />
          <span className="text-xs text-muted-foreground">{t("full")}</span>
          <span className="text-xs text-muted-foreground">{t("pass")}</span>
          {PARTS.map((part) => (
            <Row key={part} part={part} v={preset.v} invalid={!!errors.marks} />
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t("passHint")}</p>
        {error("marks")}
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="sortOrder">{t("sortOrder")}</Label>
        <Input id="sortOrder" name="sortOrder" inputMode="numeric" defaultValue={values.sortOrder ?? ""} placeholder={t("sortOrderPlaceholder")} className="max-w-28" />
      </div>
    </div>
  );
}

function Row({ part, v, invalid }: { part: (typeof PARTS)[number]; v: Values; invalid: boolean }) {
  const t = useTranslations("classSubjects");
  return (
    <>
      <Label htmlFor={`${part}Full`}>{t(`parts.${part}`)}</Label>
      <Input id={`${part}Full`} name={`${part}Full`} inputMode="numeric" defaultValue={v[`${part}Full`] ?? ""} placeholder="0" aria-invalid={invalid} />
      <Input id={`${part}Pass`} name={`${part}Pass`} inputMode="numeric" defaultValue={v[`${part}Pass`] ?? ""} placeholder="৩৩%" aria-invalid={invalid} aria-label={`${t(`parts.${part}`)} ${t("pass")}`} />
    </>
  );
}

/** "Copy subjects from Class X" for an (often empty) class. */
export function CopyForm({ toClassId, classes }: { toClassId: number; classes: { id: number; name: string; count: number }[] }) {
  const t = useTranslations("classSubjects");
  const [state, formAction, pending] = useActionState<CopyState, FormData>(copyClassSubjectsAction, {});
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="toClassId" value={toClassId} />
      <select name="fromClassId" aria-label={t("copyFrom")} className={selectClass} defaultValue={classes[0]?.id}>
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {t("copyOption", { name: c.name, count: c.count })}
          </option>
        ))}
      </select>
      <Button type="submit" variant="outline" size="sm" disabled={pending || classes.length === 0}>
        {t("copy")}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {t(`errors.${state.error}`)}
        </p>
      )}
      {state.copied ? (
        <p id="copy-done" role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
          {t("copied", { count: state.copied })}
        </p>
      ) : null}
    </form>
  );
}

/** A block's elective rule: how many electives each student takes, and whether one must be the 4th. */
export function ElectiveRuleForm(props: { classId: number; groupId: number | null; pick: number | null; fourthRequired: boolean; offered: number; inherited: number | null }) {
  const t = useTranslations("classSubjects");
  const [state, formAction, pending] = useActionState<RuleState, FormData>(saveElectiveRuleAction, {});
  const id = `rule-${props.groupId ?? "all"}`;
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-rule={props.groupId ?? "all"}>
      <input type="hidden" name="classId" value={props.classId} />
      <input type="hidden" name="groupId" value={props.groupId ?? ""} />
      <label htmlFor={`${id}-pick`} className="text-muted-foreground">{t("rule.pick")}</label>
      <Input
        key={state.at ?? 0}
        id={`${id}-pick`}
        name="pick"
        inputMode="numeric"
        defaultValue={props.pick ?? ""}
        placeholder={props.inherited !== null ? String(props.inherited) : "—"}
        className="h-7 w-14"
        aria-describedby={`${id}-hint`}
      />
      <label className="flex items-center gap-1.5">
        <input key={state.at ?? 0} type="checkbox" name="fourthRequired" defaultChecked={props.pick === null ? true : props.fourthRequired} />
        {t("rule.fourthRequired")}
      </label>
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {t("rule.save")}
      </Button>
      <span id={`${id}-hint`} className="text-xs text-muted-foreground">
        {props.inherited !== null && props.pick === null ? t("rule.inherits", { n: props.inherited }) : t("rule.hint", { n: props.offered })}
      </span>
      {state.error && <span role="alert" className="text-xs text-destructive">{t(`rule.errors.${state.error}`)}</span>}
      {state.saved && <span role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{t("rule.saved")}</span>}
    </form>
  );
}
