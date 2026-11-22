"use client";

// Form pieces shared by the admission form (new/) and the edit form ([id]/edit/):
// class/section/roll/group/electives, the student, the parents, the addresses.
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PlacePick } from "@/app/admission/_components/place-pick";
import { OCCUPATIONS } from "@/lib/occupations";
import { BLOOD_GROUPS, GENDERS, RELIGIONS } from "@/server/students/admission-schema";
import { canTick, fourthChoices } from "@/server/services/electives";
import type { AdmissionOptions } from "@/server/students/admission";

export type Values = Record<string, string | string[]>;
export const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

// ── Pieces ─────────────────────────────────────────────────────────────

export function ErrorText({ code }: { code: string }) {
  const t = useTranslations("admission.errors");
  const [key, arg] = code.split(":");
  // a count ("electiveCount:2") goes in as a number, so Bangla shows ২
  return <>{t(key, { n: arg && /^\d+$/.test(arg) ? Number(arg) : (arg ?? ""), code: arg ?? "" })}</>;
}

export function WarningText({ code }: { code: string }) {
  const t = useTranslations("admission.warnings");
  return <>{t(code)}</>;
}

export function FieldError({ errors, name }: { errors: Record<string, string>; name: string }) {
  if (!errors[name]) return null;
  return (
    <p id={`${name}-error`} className="text-sm text-destructive">
      <ErrorText code={errors[name]} />
    </p>
  );
}

export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function TextField({ name, label, values, errors, ...props }: { name: string; label: string; values: Values; errors: Record<string, string> } & React.ComponentProps<typeof Input>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} defaultValue={one(values[name])} aria-invalid={!!errors[name]} {...props} />
      <FieldError errors={errors} name={name} />
    </div>
  );
}

export function SelectField({ name, label, values, errors, choices, empty, ...props }: { name: string; label: string; values: Values; errors: Record<string, string>; choices: { value: string | number; label: string }[]; empty?: string } & React.ComponentProps<"select">) {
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

export function EnrollmentPart({ options, values, errors }: { options: AdmissionOptions; values: Values; errors: Record<string, string> }) {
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
  // the class's (or group's) rule: how many to take, a 4th required (services/electives.ts)
  const rules = options.electiveRules.filter((r) => String(r.classId) === classId);
  const rule = rules.find((r) => r.groupId !== null && String(r.groupId) === effectiveGroup) ?? rules.find((r) => r.groupId === null) ?? null;
  const nextRoll = (options.maxRolls[`${sessionOk}:${sectionId}`] ?? 0) + 1;
  // live limits (the same rules the save checks): no more than the rule's number, nothing that
  // can't end in a valid choice, and only the subjects that can be the 4th
  const offered = electives.map((e) => ({ id: e.id, fourthOnly: e.fourthOnly, needs: e.needs ?? null }));
  const chosenIds = takenElectives.map((e) => e.id);
  const fourths = fourthChoices(chosenIds, offered);
  const full = !!rule && chosenIds.length >= rule.pick;
  const askedFourth = one(values["enrollment.optionalSubjectId"]);
  const fourthDefault = fourths.some((f) => String(f) === askedFourth) ? askedFourth : rule?.fourthRequired && fourths.length === 1 ? String(fourths[0]) : "";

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
            {rule && <p className="text-xs font-medium" id="elective-rule">{t(rule.fourthRequired ? "electiveRuleFourth" : "electiveRule", { n: rule.pick })}</p>}
            {/* key: another class or group starts with fresh boxes — the ticks left in the old boxes
                would otherwise stay on screen while the count starts again from none */}
            <div key={`${classId}:${effectiveGroup}`} className="flex flex-wrap gap-2">
              {electives.map((e) => (
                <label key={e.id} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5 has-disabled:opacity-50">
                  <input
                    type="checkbox"
                    name="enrollment.electiveSubjectIds"
                    value={e.id}
                    defaultChecked={checked.includes(String(e.id))}
                    disabled={!checked.includes(String(e.id)) && !canTick(chosenIds, e.id, offered, rule)}
                    onChange={(ev) => setChecked((c) => (ev.target.checked ? [...c, String(e.id)] : c.filter((x) => x !== String(e.id))))}
                    className="size-4 accent-primary"
                  />
                  <span className="font-mono text-xs text-muted-foreground">{e.code}</span> {name(e)}
                  {e.fourthOnly && <span className="rounded bg-muted px-1.5 text-xs text-muted-foreground">{t("fourthOnly")}</span>}
                  {e.needs && electives.some((x) => x.id === e.needs) && (
                    <span className="text-xs text-muted-foreground" data-needs={e.code}>{t("fourthNeeds", { name: name(electives.find((x) => x.id === e.needs)!) })}</span>
                  )}
                </label>
              ))}
            </div>
            {electives.some((e) => !checked.includes(String(e.id)) && !canTick(chosenIds, e.id, offered, rule)) && (
              <p className="text-xs text-muted-foreground" id="electives-locked">{t(full ? "electivesFull" : "electivesLocked")}</p>
            )}
            <FieldError errors={errors} name="enrollment.electiveSubjectIds" />
            {takenElectives.length > 0 && (
              // key: the list of choices changes with the ticks above
              <div key={takenElectives.map((e) => e.id).join(",")} className="flex flex-wrap items-center gap-3 pt-1 text-sm">
                <span className="font-medium">{t("fourth")}</span>
                {!rule?.fourthRequired && (
                  <label className="flex items-center gap-1.5">
                    <input type="radio" name="enrollment.optionalSubjectId" value="" defaultChecked={fourthDefault === ""} className="size-4 accent-primary" />
                    {t("noFourth")}
                  </label>
                )}
                {takenElectives.map((e) => (
                  <label key={e.id} className="flex items-center gap-1.5 has-disabled:opacity-50">
                    {/* only a subject that can be the 4th (the others must stay main subjects) */}
                    <input type="radio" name="enrollment.optionalSubjectId" value={e.id} defaultChecked={String(e.id) === fourthDefault} disabled={!fourths.includes(e.id)} className="size-4 accent-primary" />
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

/** `photo`: the admission form's photo box (the edit form changes the photo on the profile page). */
export function StudentPart({ values, errors, photo }: { values: Values; errors: Record<string, string>; photo?: React.ReactNode }) {
  const t = useTranslations("admissionForm");
  const p = { values, errors };
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("studentTitle")}</CardTitle>
      </CardHeader>
      <CardContent className={photo ? "grid gap-6 md:grid-cols-[1fr_11rem]" : undefined}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="student.nameBn" label={t("nameBn")} placeholder={t("nameBnHint")} {...p} />
          <TextField name="student.nameEn" label={t("nameEn")} placeholder="MD. RAKIB HASAN" autoCapitalize="characters" {...p} />
          <TextField name="student.dateOfBirth" label={t("dateOfBirth")} type="date" {...p} />
          <TextField name="student.birthRegNo" label={t("birthRegNo")} inputMode="numeric" placeholder={t("birthRegNoPlaceholder")} {...p} />
          <div className="grid grid-cols-3 gap-3 sm:col-span-2">
            <SelectField name="student.gender" label={t("gender")} empty={t("pick")} choices={GENDERS.map((g) => ({ value: g, label: t(`genders.${g}`) }))} {...p} />
            <SelectField name="student.religion" label={t("religion")} empty={t("pick")} choices={RELIGIONS.map((r) => ({ value: r, label: t(`religions.${r}`) }))} {...p} />
            <SelectField name="student.bloodGroup" label={t("bloodGroup")} empty={t("unknown")} choices={BLOOD_GROUPS.map((b) => ({ value: b, label: b.replace("_POS", "+").replace("_NEG", "−") }))} {...p} />
          </div>
          <TextField name="student.admissionDate" label={t("admissionDate")} type="date" {...p} />
          <TextField name="student.previousSchool" label={t("previousSchool")} {...p} />
        </div>
        {photo}
      </CardContent>
    </Card>
  );
}

// ── 3. The parents (and, when admitting, who the guardian is) ─────────

/** The common occupations as suggestions for every "occupation" box on the page (free text still). */
export function OccupationList() {
  const bn = useLocale() === "bn";
  return (
    <datalist id="occupations">
      {OCCUPATIONS.map((o) => (
        <option key={o.en} value={bn ? o.bn : o.en} />
      ))}
    </datalist>
  );
}

type Who = "father" | "mother";

/**
 * Father and mother side by side (name, English name, NID, work, "has died"). `guardians`: the
 * admission form — each parent's mobile too, and below them "who is the guardian?": a parent is
 * taken from their own box (nothing typed twice), someone else gets their own boxes.
 */
export function ParentsPart({ values, errors, guardians }: { values: Values; errors: Record<string, string>; guardians?: React.ReactNode }) {
  const t = useTranslations("admissionForm");
  const [dead, setDead] = useState({ father: one(values["student.fatherDead"]) === "on", mother: one(values["student.motherDead"]) === "on" });
  const p = { values, errors };
  const box = (who: Who) => (
    <fieldset key={who} className="space-y-3 rounded-lg border p-3" data-parent={who}>
      <div className="flex items-center justify-between gap-2">
        <legend className="text-sm font-semibold">{t(`${who}Title`)}</legend>
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" name={`student.${who}Dead`} defaultChecked={dead[who]} onChange={(e) => setDead((d) => ({ ...d, [who]: e.target.checked }))} className="size-3.5 accent-primary" />
          {t("dead")}
        </label>
      </div>
      <TextField name={`student.${who}Name`} label={t(`${who}Name`)} placeholder={t("parentNameHint")} {...p} />
      <TextField name={`student.${who}NameEn`} label={t("parentNameEn")} autoCapitalize="characters" {...p} />
      {guardians && !dead[who] && <TextField name={`student.${who}Phone`} label={t("parentPhone")} inputMode="tel" placeholder="01XXXXXXXXX" {...p} />}
      <div className="grid grid-cols-2 gap-3">
        <TextField name={`student.${who}Nid`} label={t("nid")} inputMode="numeric" {...p} />
        <TextField name={`student.${who}Occupation`} label={t("occupation")} list="occupations" autoComplete="off" {...p} />
      </div>
    </fieldset>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t(guardians ? "parentsGuardianTitle" : "parentsTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <OccupationList />
        <div className="grid gap-4 md:grid-cols-2">
          {box("father")}
          {box("mother")}
        </div>
        {guardians}
      </CardContent>
    </Card>
  );
}

// ── 4. The addresses ──────────────────────────────────────────────────

const placeLook = { field: selectClass, label: "mb-1.5 block text-sm font-medium" };

/**
 * Present and permanent address, each picked from the country's list (division → … → union,
 * then village and post office). A student saved before the list (only a line of text) shows that
 * line until a place is picked; it can still be written by hand when the list doesn't fit.
 */
export function AddressPart({ values, errors }: { values: Values; errors: Record<string, string> }) {
  const t = useTranslations("admissionForm");
  const [same, setSame] = useState(one(values["student.sameAddress"]) === "on");
  const side = (k: "present" | "permanent") => {
    const picked = !!one(values[`student.${k}.division`]);
    const text = one(values[`student.${k}Address`]);
    return (
      <div className="space-y-3" data-address={k}>
        <PlacePick side={k} prefix="student." values={values} errors={errors} look={placeLook} />
        {/* the line by hand: an older student's address, or when the list doesn't fit */}
        <details open={!picked && !!text} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">{t(picked ? "addressLineAuto" : "addressByHand")}</summary>
          <Textarea id={`student.${k}Address`} name={`student.${k}Address`} defaultValue={picked ? "" : text} maxLength={300} className="mt-2" placeholder={t("addressByHandHint")} />
        </details>
      </div>
    );
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("addressTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t("presentAddress")}</h3>
          {side("present")}
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{t("permanentAddress")}</h3>
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" id="student.sameAddress" name="student.sameAddress" defaultChecked={same} onChange={(e) => setSame(e.target.checked)} className="size-4 accent-primary" />
              {t("sameAddress")}
            </label>
          </div>
          {!same && side("permanent")}
        </div>
      </CardContent>
    </Card>
  );
}
