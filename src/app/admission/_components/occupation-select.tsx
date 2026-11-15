"use client";

// A parent's work on the online application: picked from the common list (src/lib/occupations.ts),
// or "other" and typed. The form sends one field (`name`) with the word itself, so the office,
// the copy and the admission form read it as before. A saved word not in the list opens as "other".
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { OCCUPATIONS } from "@/lib/occupations";
import { field, label } from "./site-form";

const OTHER = "__other";

export function OccupationSelect({ name, text, value, error }: { name: string; text: string; value: string | undefined; error?: string }) {
  const t = useTranslations("apply");
  const bn = useLocale() === "bn";
  const word = (o: (typeof OCCUPATIONS)[number]) => (bn ? o.bn : o.en);
  const saved = (value ?? "").trim();
  const known = OCCUPATIONS.find((o) => o.bn === saved || o.en === saved);
  const [pick, setPick] = useState(known ? word(known) : saved ? OTHER : "");
  const [own, setOwn] = useState(known ? "" : saved);
  return (
    <div data-occupation={name}>
      <label htmlFor={name} className={label}>{text}</label>
      <select id={name} defaultValue={pick} onChange={(e) => setPick(e.target.value)} aria-invalid={!!error} className={field}>
        <option value="">{t("pick")}</option>
        {OCCUPATIONS.map((o) => <option key={o.en} value={word(o)}>{word(o)}</option>)}
        <option value={OTHER}>{t("parent.otherWork")}</option>
      </select>
      {pick === OTHER && (
        <input
          id={`${name}-own`} defaultValue={own} onChange={(e) => setOwn(e.target.value)} maxLength={80} autoComplete="off"
          placeholder={t("parent.otherWorkHint")} aria-label={t("parent.otherWorkHint")} aria-invalid={!!error} className={`${field} mt-2`}
        />
      )}
      <input type="hidden" name={name} value={pick === OTHER ? own : pick} />
      {error && <p className="mt-1 text-sm text-[#B42318]" role="alert" data-error={name}>{t(`errors.${error}`)}</p>}
    </div>
  );
}
