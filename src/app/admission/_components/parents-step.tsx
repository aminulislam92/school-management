"use client";

// The parents' step of the online application: the father and the mother side by side
// (names in Bangla and English, NID and work required for a living parent, their own mobile if
// they have one; "has died" hides the rest), then who the guardian is and the guardian's mobile;
// someone else as guardian gives their name, who they are, NID and work too.
// The guardian parent's own mobile is the guardian's, so that box is not asked twice.
// Radios and checkboxes are uncontrolled (defaultChecked + onChange, see CLAUDE.md "Forms").
import { useState } from "react";
import { useTranslations } from "next-intl";
import { RELATIONS } from "@/server/students/admission-schema";
import { OccupationSelect } from "./occupation-select";
import { field, label } from "./site-form";

type Who = "father" | "mother";

export function ParentsStep({ v, errors }: { v: Record<string, string>; errors: Record<string, string> }) {
  const t = useTranslations("apply");
  const tf = useTranslations("admissionForm");
  const [guardian, setGuardian] = useState(v.guardianRelation || "FATHER");
  const [dead, setDead] = useState({ father: v.fatherDead === "on", mother: v.motherDead === "on" });

  const err = (k: string) => errors[k] && <p className="mt-1 text-sm text-[#B42318]" role="alert" data-error={k}>{t(`errors.${errors[k]}`)}</p>;
  const box = (k: string, text: string, o: { max: number; inputMode?: "tel" | "numeric"; placeholder?: string; autoComplete?: string } = { max: 100 }) => (
    <div>
      <label htmlFor={k} className={label}>{text}</label>
      <input id={k} name={k} defaultValue={v[k]} maxLength={o.max} inputMode={o.inputMode} placeholder={o.placeholder} autoComplete={o.autoComplete ?? "off"} aria-invalid={!!errors[k]} className={field} />
      {err(k)}
    </div>
  );
  const parent = (who: Who) => {
    const isGuardian = guardian === (who === "father" ? "FATHER" : "MOTHER");
    return (
      <div key={who} className="space-y-3 border border-[#D5DBE0] p-4" data-parent={who}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold">{t(`parent.${who}`)}</h4>
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name={`${who}Dead`} defaultChecked={dead[who]} onChange={(e) => setDead((d) => ({ ...d, [who]: e.target.checked }))} className="size-4 accent-[var(--site-main)]" />
            {t("parent.dead")}
          </label>
        </div>
        {box(`${who}Name`, t("parent.nameBn"))}
        {box(`${who}NameEn`, t("parent.nameEn"), { max: 100, placeholder: who === "father" ? "MD. KARIM UDDIN" : "SALMA BEGUM" })}
        {!dead[who] && (
          <div className="grid gap-3 sm:grid-cols-2">
            {!isGuardian && box(`${who}Phone`, t("parent.phone"), { max: 20, inputMode: "tel", placeholder: "01XXXXXXXXX" })}
            {box(`${who}Nid`, t("parent.nid"), { max: 20, inputMode: "numeric", placeholder: t("parent.nidHint") })}
            <div className={isGuardian ? "" : "sm:col-span-2"}><OccupationSelect name={`${who}Occupation`} text={t("parent.occupation")} value={v[`${who}Occupation`]} error={errors[`${who}Occupation`]} /></div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">{parent("father")}{parent("mother")}</div>
      <div className="space-y-3 border border-[#D5DBE0] p-4">
        <fieldset>
          <legend className={label}>{t("fields.guardianRelation")}</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {RELATIONS.map((r) => (
              <label key={r} className="flex items-center gap-1.5">
                <input type="radio" name="guardianRelation" value={r} defaultChecked={guardian === r} onChange={() => setGuardian(r)} className="size-4 accent-[var(--site-main)]" />
                {r === "OTHER" ? t("parent.someoneElse") : tf(`relations.${r}`)}
              </label>
            ))}
          </div>
          {err("guardianRelation")}
        </fieldset>
        {guardian === "OTHER" && (
          <div className="grid gap-3 sm:grid-cols-2">
            {box("guardianName", t("fields.guardianName"))}
            {box("guardianLabel", t("fields.guardianLabel"), { max: 40, placeholder: t("parent.labelHint") })}
            {box("guardianNid", t("parent.nid"), { max: 20, inputMode: "numeric", placeholder: t("parent.nidHint") })}
            <OccupationSelect name="guardianOccupation" text={t("parent.occupation")} value={v.guardianOccupation} error={errors.guardianOccupation} />
          </div>
        )}
        <div className="sm:max-w-sm">{box("phone", t("fields.phone"), { max: 20, inputMode: "tel", placeholder: "01XXXXXXXXX", autoComplete: "tel" })}</div>
        <p className="text-sm text-[#56616D]">{t("phoneHint")}</p>
      </div>
    </div>
  );
}
