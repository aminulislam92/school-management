"use client";

// The parents' online application (T6.9): which class, the child, the parents, the contact.
// Large plain fields in the school's colour; errors under each field and one line at the top.
// The form follows the class picked: its age limit under the date of birth, the previous school
// required above class One, a group for 9-12, and the SSC result for 11-12 (the server checks
// the same, src/server/admission/admission-schema.ts classRules).
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import type { ApplyState } from "@/server/admission/apply-actions";
import { HONEYPOT, SSC_BOARDS, type FormNeeds } from "@/server/admission/admission-schema";
import { GENDERS, RELATIONS, RELIGIONS } from "@/server/students/admission-schema";
import { field, label } from "./site-form";

export type ApplySeat = { id: number; className: string; seats: number; fee: string; selection: string; phase: string; needs: FormNeeds; ageHint: string | null };
export type ApplyGroup = { id: number; name: string };

export function ApplyForm({ action, seats, groups }: { action: (prev: ApplyState, f: FormData) => Promise<ApplyState>; seats: ApplySeat[]; groups: ApplyGroup[] }) {
  const t = useTranslations("apply");
  const tf = useTranslations("admissionForm");
  const [state, formAction, pending] = useActionState(action, {});
  const router = useRouter();
  useEffect(() => {
    if (state.token) router.push(`/admission/a/${state.token}?new=1`);
  }, [state.token, router]);
  const v = state.values ?? {};
  const openSeats = seats.filter((s) => s.phase === "open");
  const openCount = openSeats.length;
  // the class picked decides which fields show (a radio may not be controlled: track it with onChange)
  // (the picked one survives a failed save: the state lives outside the re-keyed fields)
  const [picked, setChosenId] = useState<number | null>(null);
  const chosenId = picked ?? (v.seatId ? Number(v.seatId) : openCount === 1 ? openSeats[0].id : null);
  const chosen = seats.find((s) => s.id === chosenId) ?? null;
  const needs = chosen?.needs ?? { prevSchool: false, group: false, ssc: false };
  const bad = (k: string) => !!state.errors?.[k];
  const err = (k: string) => state.errors?.[k] && <p className="mt-1 text-sm text-[#B42318]" role="alert" data-error={k}>{t(`errors.${state.errors[k]}`)}</p>;
  const text = (k: string, opts: { type?: string; inputMode?: "numeric" | "tel" | "decimal"; placeholder?: string; autoComplete?: string; max?: number; label?: string; hint?: string | null } = {}) => (
    <div>
      <label htmlFor={k} className={label}>{opts.label ?? t(`fields.${k}`)}</label>
      <input id={k} name={k} type={opts.type ?? "text"} inputMode={opts.inputMode} placeholder={opts.placeholder} autoComplete={opts.autoComplete ?? "off"} maxLength={opts.max ?? 150} defaultValue={v[k]} aria-invalid={bad(k)} className={field} />
      {opts.hint && <p className="mt-1 text-sm text-[#56616D]" data-hint={k}>{opts.hint}</p>}
      {err(k)}
    </div>
  );
  const choice = (k: string, values: readonly (string | number)[], labelOf: (x: string) => string) => (
    <div>
      <label htmlFor={k} className={label}>{t(`fields.${k}`)}</label>
      <select id={k} name={k} defaultValue={v[k] ?? ""} aria-invalid={bad(k)} className={field}>
        <option value="">{t("pick")}</option>
        {values.map((x) => <option key={x} value={x}>{labelOf(String(x))}</option>)}
      </select>
      {err(k)}
    </div>
  );
  const section = "space-y-4 border-t border-[#E2E6EA] pt-6";
  const heading = "text-lg font-bold";

  return (
    <form action={formAction} className="space-y-8" id="apply-form" noValidate>
      {(state.error || state.errors) && (
        <p role="alert" className="border-l-4 border-[#B42318] bg-[#FEF3F2] p-3 text-sm text-[#7A271A]" id="apply-error">
          {state.error ? t(`applyErrors.${state.error}`) : t("fixErrors")}
        </p>
      )}
      <div key={state.at ?? 0} className="space-y-8">
        <fieldset className="space-y-3">
          <legend className={heading}>{t("pickClass")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {seats.map((s) => {
              const open = s.phase === "open";
              return (
                <label key={s.id} className={`flex items-start gap-3 border p-3 ${open ? "cursor-pointer border-[#AEB7C0] has-checked:border-[var(--site-main)] has-checked:bg-[var(--site-tint)] has-focus-visible:ring-2 has-focus-visible:ring-[var(--site-main)]/40" : "cursor-not-allowed border-[#E2E6EA] bg-[#F7F8F9] text-[#8A949E]"}`} data-seat-phase={s.phase}>
                  <input type="radio" name="seatId" value={s.id} disabled={!open} defaultChecked={open && (v.seatId === String(s.id) || openCount === 1)} onChange={() => setChosenId(s.id)} className="mt-1 size-4 accent-[var(--site-main)]" />
                  <span>
                    <span className="block font-semibold">{s.className}</span>
                    <span className="block text-sm">{open ? t("seatLine", { seats: s.seats, fee: s.fee, how: t(`selections.${s.selection}`) }) : t(`phases.${s.phase}`)}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {err("seatId")}
        </fieldset>

        <fieldset className={section}>
          <legend className={heading}>{t("childTitle")}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {text("nameBn", { placeholder: t("nameBnPlaceholder"), max: 100 })}
            {text("nameEn", { placeholder: t("nameEnPlaceholder"), max: 100 })}
            {text("dateOfBirth", { type: "date", hint: chosen?.ageHint })}
            {text("birthRegNo", { inputMode: "numeric", placeholder: t("birthRegPlaceholder"), max: 30 })}
            {choice("gender", GENDERS, (x) => tf(`genders.${x}`))}
            {choice("religion", RELIGIONS, (x) => tf(`religions.${x}`))}
            {text("prevSchool", { label: needs.prevSchool ? t("fields.prevSchoolRequired") : undefined })}
            {text("prevClass", { max: 50, label: needs.prevSchool ? t("fields.prevClassRequired") : undefined })}
            {needs.group && choice("groupId", groups.map((g) => g.id), (id) => groups.find((g) => g.id === Number(id))?.name ?? id)}
          </div>
        </fieldset>

        {needs.ssc && (
          <fieldset className={section} id="ssc-fields">
            <legend className={heading}>{t("sscTitle")}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {text("sscRoll", { inputMode: "numeric", max: 10 })}
              {text("sscRegNo", { inputMode: "numeric", max: 12 })}
              {choice("sscBoard", SSC_BOARDS, (b) => t(`boards.${b}`))}
              {text("sscYear", { inputMode: "numeric", max: 4, placeholder: "2026" })}
              {text("sscGpa", { inputMode: "decimal", max: 4, placeholder: "5.00" })}
            </div>
          </fieldset>
        )}

        <fieldset className={section}>
          <legend className={heading}>{t("parentsTitle")}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {text("fatherName", { max: 100 })}
            {text("motherName", { max: 100 })}
            {choice("guardianRelation", RELATIONS, (x) => tf(`relations.${x}`))}
            {text("phone", { inputMode: "tel", placeholder: "01XXXXXXXXX", autoComplete: "tel", max: 20 })}
          </div>
          <div>
            <label htmlFor="address" className={label}>{t("fields.address")}</label>
            <textarea id="address" name="address" rows={3} maxLength={300} defaultValue={v.address} aria-invalid={bad("address")} className={`${field} h-auto py-2`} />
            {err("address")}
          </div>
          <p className="text-sm text-[#56616D]">{t("phoneHint")}</p>
        </fieldset>
      </div>

      {/* Hidden from people; a bot that fills it is turned away (T6.9). */}
      <div aria-hidden className="absolute left-[-10000px] top-auto size-px overflow-hidden">
        <label htmlFor={HONEYPOT}>Website</label>
        <input id={HONEYPOT} name={HONEYPOT} tabIndex={-1} autoComplete="off" />
      </div>

      <div className="border-t border-[#E2E6EA] pt-6">
        <p className="mb-4 max-w-[68ch] text-sm text-[#2E3A46]">{t("declaration")}</p>
        <button type="submit" disabled={pending || !!state.token} id="apply-submit" className="inline-flex h-12 items-center gap-2 bg-[var(--site-main)] px-6 text-lg font-semibold text-white hover:bg-[var(--site-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)] disabled:opacity-60">
          <Send className="size-5" />{pending || state.token ? t("sending") : t("submit")}
        </button>
      </div>
    </form>
  );
}
