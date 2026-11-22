"use client";

// T10.9: the elective and 4th subjects on the online application (class 9 / 11), with the same
// live limits as the office's admission form (services/electives.ts): no more than the class's
// number, nothing that can't end in a valid choice (Science: Agriculture → only Biology), and only
// a subject that can be the 4th. The ticks go in one hidden field ("12,15"), so a draft keeps them.
// The parent's choice is a preference: the office may change it before admission.
// Inside the form's useActionState: boxes and radios stay uncontrolled (defaultChecked + onChange);
// the parent remounts this (key) after a failed save, and the 4th radios remount with the ticks.
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { canTick, type ElectiveRule, fourthChoices, type OfferedElective } from "@/server/services/electives";

type Props = {
  offered: readonly OfferedElective[];
  rule: ElectiveRule | null;
  initialIds: string; // "12,15"
  initialFourth: string;
  error: (key: string) => React.ReactNode;
  /** the parent's "this is your preference" line (the office's change form leaves it out) */
  note?: boolean;
};

export function SubjectPick({ offered, rule, initialIds, initialFourth, error, note = true }: Props) {
  const t = useTranslations("apply.subjects");
  const bn = useLocale() === "bn";
  const name = (e: { nameBn: string; nameEn: string }) => (bn ? e.nameBn : e.nameEn);
  const ids = new Set(offered.map((e) => e.id));
  const [checked, setChecked] = useState<number[]>(() => initialIds.split(",").map(Number).filter((id) => ids.has(id)));
  const fourths = fourthChoices(checked, offered);
  // the 4th as picked; else the only one possible when a 4th is required
  const [fourth, setFourth] = useState<number | null>(() => (initialFourth && checked.includes(Number(initialFourth)) ? Number(initialFourth) : null));
  const fourthNow = fourth !== null && fourths.includes(fourth) ? fourth : rule?.fourthRequired && fourths.length === 1 ? fourths[0] : null;
  const blocked = (id: number) => !checked.includes(id) && !canTick(checked, id, offered, rule);
  const taken = offered.filter((e) => checked.includes(e.id));

  return (
    <fieldset className="space-y-3 sm:col-span-2" id="subject-pick">
      <legend className="text-sm font-medium text-[#2E3A46]">{t("title")}</legend>
      <p className="text-sm text-[#56616D]">{rule ? t(rule.fourthRequired ? "ruleFourth" : "rule", { n: rule.pick }) : t("free")}</p>
      <input type="hidden" name="electiveSubjectIds" value={checked.join(",")} />
      <div className="flex flex-wrap gap-2">
        {offered.map((e) => (
          <label key={e.id} className="flex cursor-pointer items-center gap-2 border border-[#AEB7C0] px-3 py-2 text-sm has-checked:border-[var(--site-main)] has-checked:bg-[var(--site-tint)] has-disabled:cursor-not-allowed has-disabled:opacity-50" data-subject={e.code}>
            <input
              type="checkbox"
              defaultChecked={checked.includes(e.id)}
              disabled={blocked(e.id)}
              onChange={(ev) => setChecked((c) => (ev.target.checked ? [...c, e.id] : c.filter((x) => x !== e.id)))}
              className="size-4 accent-[var(--site-main)]"
            />
            <span className="font-mono text-xs text-[#56616D]">{e.code}</span> {name(e)}
            {e.fourthOnly && <span className="bg-[#F1F3F5] px-1.5 text-xs text-[#56616D]">{t("fourthOnly")}</span>}
          </label>
        ))}
      </div>
      {offered.some((e) => blocked(e.id)) && <p className="text-xs text-[#56616D]" data-hint="subjects">{t(rule && checked.length >= rule.pick ? "full" : "locked")}</p>}
      {error("electiveSubjectIds")}
      {taken.length > 0 && (
        <div key={checked.join(",")} className="flex flex-wrap items-center gap-3 text-sm" id="fourth-pick">
          <span className="font-medium">{t("fourth")}</span>
          {!rule?.fourthRequired && (
            <label className="flex items-center gap-1.5">
              <input type="radio" name="optionalSubjectId" value="" defaultChecked={fourthNow === null} onChange={() => setFourth(null)} className="size-4 accent-[var(--site-main)]" />
              {t("noFourth")}
            </label>
          )}
          {taken.map((e) => (
            <label key={e.id} className="flex items-center gap-1.5 has-disabled:opacity-50">
              <input type="radio" name="optionalSubjectId" value={e.id} defaultChecked={fourthNow === e.id} disabled={!fourths.includes(e.id)} onChange={() => setFourth(e.id)} className="size-4 accent-[var(--site-main)]" />
              {name(e)}
            </label>
          ))}
        </div>
      )}
      {taken.length === 0 && <input type="hidden" name="optionalSubjectId" value="" />}
      {error("optionalSubjectId")}
      {note && <p className="text-xs text-[#56616D]">{t("preference")}</p>}
    </fieldset>
  );
}
