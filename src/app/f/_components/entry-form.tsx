"use client";

// T28: one child's details, on one page: the family fills it in on a phone from the class's link,
// the office from a paper form or to correct one. The boxes a school can't do without come first;
// what may stay empty is folded at the end. Errors come from the server, next to their boxes.
// Uncontrolled boxes inside useActionState (see CLAUDE.md "Forms"): `key={state.at}` refills them.
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { HONEYPOT } from "@/server/admission/admission-schema";
import { type ClassRule, offerFor, type OfferedElective } from "@/server/services/electives";
import { BLOOD_GROUPS, GENDERS, RELATIONS, RELIGIONS } from "@/server/students/admission-schema";
import type { EntryState } from "@/server/students/entry-actions";
import { type EntryKey, type EntryNeeds, type EntryValues, OPTIONAL_KEYS } from "@/server/students/entry-schema";
import { OccupationSelect } from "../../admission/_components/occupation-select";
import { PhotoPick } from "../../admission/_components/photo-pick";
import { PlacePick } from "../../admission/_components/place-pick";
import { field, label } from "../../admission/_components/site-form";
import { SubjectPick } from "../../admission/_components/subject-pick";
import { PhoneVerify, type PhoneVerifyProps, type Proved } from "./phone-verify";

export type EntryChoices = {
  classId: number; needs: EntryNeeds;
  sections: { id: number; label: string; groupId: number | null }[];
  groups: { id: number; name: string }[];
  subjects: { electives: OfferedElective[]; rules: ClassRule[] };
};
type Props = {
  action: (prev: EntryState, f: FormData) => Promise<EntryState>;
  choices: EntryChoices;
  values?: EntryValues;
  photo?: string; // the saved photo as a data URL (shown, not sent again)
  submit: string;
  /** Where to go after saving: the family's own copy, or the office's page. */
  to: "copy" | "stay" | string;
  /** T28.9: the class's form proves the guardian's mobile by an SMS code (the families' side only). */
  phoneCheck?: { send: PhoneVerifyProps["send"]; check: PhoneVerifyProps["check"]; savedPhone?: string };
};
type Verify = Omit<PhoneVerifyProps, "savedPhone"> & { savedPhone?: string };

export function EntryForm({ action, choices, values, photo, submit, to, phoneCheck }: Props) {
  const t = useTranslations("studentEntry");
  const router = useRouter();
  const [state, formAction, pending] = useActionState(action, {});
  const top = useRef<HTMLDivElement>(null);
  const saved = !!state.token;
  const [proved, setProved] = useState<Proved>(null);
  const verify: Verify | undefined = phoneCheck && { ...phoneCheck, proved, onProved: setProved };
  useEffect(() => {
    if (!state.at) return;
    if (saved && to !== "stay") router.push(to === "copy" ? `/f/e/${state.token}?new=1` : to);
    else if (saved) top.current?.focus();
    else (document.querySelector<HTMLElement>("#entry-form [data-error]") ?? top.current)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [state, saved, to, router]);

  return (
    <form action={formAction} id="entry-form" noValidate className="space-y-8">
      <div ref={top} tabIndex={-1} className="scroll-mt-24 focus:outline-none">
        {saved && to === "stay" && <p role="status" className="border-l-4 border-[var(--site-main)] bg-[var(--site-tint)] p-3" id="entry-saved">{t("savedNext", { no: state.entryNo ?? 0 })}</p>}
        {state.error && <p role="alert" className="border-l-4 border-[#B42318] bg-[#FEF3F2] p-3 text-[#7A271A]" id="entry-error">{t(`sendErrors.${state.error}`)}</p>}
      </div>
      <Boxes key={state.at ?? 0} choices={choices} v={saved ? undefined : (state.values ?? values)} photo={saved ? undefined : (state.photo ?? photo)} errors={state.errors ?? {}} verify={verify} />
      {/* Hidden from people; a bot that fills it is turned away. */}
      <div aria-hidden className="absolute left-[-10000px] top-auto size-px overflow-hidden">
        <label htmlFor={HONEYPOT}>Website</label>
        <input id={HONEYPOT} name={HONEYPOT} tabIndex={-1} autoComplete="off" />
      </div>
      <button type="submit" disabled={pending || (saved && to !== "stay")} id="entry-submit" className="inline-flex h-12 w-full items-center justify-center gap-2 bg-[var(--site-main)] px-6 text-lg font-semibold text-white hover:bg-[var(--site-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)] disabled:opacity-60 sm:w-auto">
        <Send className="size-5" />{pending ? t("sending") : submit}
      </button>
    </form>
  );
}

function Boxes({ choices, v = {} as EntryValues, photo, errors, verify }: { choices: EntryChoices; v?: EntryValues; photo?: string; errors: Record<string, string>; verify?: Verify }) {
  const t = useTranslations("studentEntry");
  const ta = useTranslations("apply");
  const tf = useTranslations("admissionForm");
  const bn = useLocale() === "bn";
  const { needs, sections, groups, subjects } = choices;
  const [sectionId, setSection] = useState(v.sectionId || (sections.length === 1 ? String(sections[0].id) : ""));
  const [groupId, setGroup] = useState(v.groupId ?? "");
  const [guardian, setGuardian] = useState(v.guardianRelation || "FATHER");
  const [same, setSame] = useState(v.nameBn === undefined || v.sameAddress === "on"); // a new form: most families live at home
  // a section of one group (নবম-বিজ্ঞান) decides the group
  const fixed = sections.find((s) => String(s.id) === sectionId)?.groupId ?? null;
  const groupNow = needs.group ? (fixed !== null ? String(fixed) : groupId) : "";
  const offer = !needs.group || groupNow ? offerFor(subjects.electives, subjects.rules, choices.classId, groupNow ? Number(groupNow) : null) : null;

  const message = (code: string) => {
    const [k, n] = code.split(":");
    return t.has(`errors.${k}`) ? t(`errors.${k}`, { n: n ?? "" }) : ta.has(`errors.${k}`) ? ta(`errors.${k}`) : t("errors.form");
  };
  const err = (k: string) => errors[k] && <p className="mt-1 text-sm text-[#B42318]" role="alert" data-error={k}>{message(errors[k])}</p>;
  const text = (k: EntryKey, o: { label?: string; type?: string; inputMode?: "numeric" | "tel"; placeholder?: string; max?: number; autoComplete?: string } = {}) => (
    <div>
      <label htmlFor={k} className={label}>{o.label ?? t(`fields.${k}`)}</label>
      <input id={k} name={k} type={o.type ?? "text"} inputMode={o.inputMode} placeholder={o.placeholder} maxLength={o.max ?? 100} autoComplete={o.autoComplete ?? "off"} defaultValue={v[k]} aria-invalid={!!errors[k]} className={field} />
      {err(k)}
    </div>
  );
  const choice = (k: EntryKey, list: { value: string; label: string }[], o: { first?: string; now?: string; onChange?: (x: string) => void } = {}) => (
    <div>
      <label htmlFor={k} className={label}>{t(`fields.${k}`)}</label>
      <select id={k} name={k} defaultValue={o.now ?? v[k] ?? ""} aria-invalid={!!errors[k]} className={field} onChange={(e) => o.onChange?.(e.target.value)}>
        <option value="">{o.first ?? ta("pick")}</option>
        {list.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
      </select>
      {err(k)}
    </div>
  );
  const tick = (k: "fatherDead" | "motherDead") => (
    <label className="mt-1.5 inline-flex items-center gap-1.5 text-sm"><input type="checkbox" name={k} defaultChecked={v[k] === "on"} className="size-4 accent-[var(--site-main)]" />{t(`fields.${k}`)}</label>
  );
  const heading = "text-xl font-bold";
  const grid = "mt-4 grid gap-4 sm:grid-cols-2";
  const optionalOpen = OPTIONAL_KEYS.some((k) => errors[k]) || !!errors.photo;
  // PlacePick and PhotoPick say their own errors from the online admission's words
  const place = Object.fromEntries(Object.entries(errors).filter(([k]) => k.startsWith("present.") || k.startsWith("permanent.")));

  return (
    <div className="space-y-8">
      <fieldset>
        <legend className={heading}>{t("classPart")}</legend>
        <div className={grid}>
          {choice("sectionId", sections.map((s) => ({ value: String(s.id), label: s.label })), { now: sectionId, onChange: setSection })}
          {text("roll", { inputMode: "numeric", max: 5 })}
          {needs.group && (fixed !== null
            ? <div><p className={label}>{t("fields.groupId")}</p><p className="flex h-11 items-center font-semibold">{groups.find((g) => g.id === fixed)?.name}</p><input type="hidden" name="groupId" value={fixed} /></div>
            : choice("groupId", groups.map((g) => ({ value: String(g.id), label: g.name })), { now: groupId, onChange: setGroup }))}
          {offer && offer.offered.length > 0 && (
            <SubjectPick key={`${groupNow}`} offered={offer.offered} rule={offer.rule} initialIds={v.groupId === groupNow || !needs.group ? (v.electiveSubjectIds ?? "") : ""} initialFourth={v.optionalSubjectId ?? ""} error={err} note={false} />
          )}
        </div>
      </fieldset>

      <fieldset>
        <legend className={heading}>{t("childPart")}</legend>
        <div className={grid}>
          {text("nameBn", { placeholder: ta("nameBnPlaceholder") })}
          {text("nameEn", { placeholder: ta("nameEnPlaceholder") })}
          {text("dateOfBirth", { type: "date" })}
          {choice("gender", GENDERS.map((g) => ({ value: g, label: tf(`genders.${g}`) })))}
          {choice("religion", RELIGIONS.map((r) => ({ value: r, label: tf(`religions.${r}`) })))}
        </div>
      </fieldset>

      <fieldset>
        <legend className={heading}>{t("parentsPart")}</legend>
        <div className={grid}>
          <div className="space-y-4">{text("fatherName")}{tick("fatherDead")}{needs.parentsEn && text("fatherNameEn", { placeholder: "MD. KARIM UDDIN" })}</div>
          <div className="space-y-4">{text("motherName")}{tick("motherDead")}{needs.parentsEn && text("motherNameEn", { placeholder: "SALMA BEGUM" })}</div>
        </div>
        <fieldset className="mt-5">
          <legend className={label}>{t("fields.guardianRelation")}</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {RELATIONS.map((r) => (
              <label key={r} className="flex min-h-9 items-center gap-1.5">
                <input type="radio" name="guardianRelation" value={r} defaultChecked={guardian === r} onChange={() => setGuardian(r)} className="size-4 accent-[var(--site-main)]" />
                {r === "OTHER" ? ta("parent.someoneElse") : tf(`relations.${r}`)}
              </label>
            ))}
          </div>
          {err("guardianRelation")}
        </fieldset>
        <div className={grid}>
          {guardian === "OTHER" && <>{text("guardianName")}{text("guardianLabel", { max: 40, placeholder: ta("parent.labelHint") })}</>}
          {verify
            ? <PhoneVerify {...verify} initial={v.phone ?? ""} error={err("phone")} />
            : text("phone", { inputMode: "tel", max: 20, placeholder: "01XXXXXXXXX", autoComplete: "tel" })}
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={heading}>{t("addressPart")}</legend>
        <PlacePick side="present" values={v} errors={place} />
        <label className="flex items-center gap-2">
          <input type="checkbox" name="sameAddress" defaultChecked={same} onChange={(e) => setSame(e.target.checked)} className="size-4 accent-[var(--site-main)]" id="same-address" />
          {t("fields.sameAddress")}
        </label>
        {!same && <><p className="font-semibold">{ta("place.permanent")}</p><PlacePick side="permanent" values={v} errors={place} /></>}
      </fieldset>

      <details open={optionalOpen || undefined} className="border border-[#D5DBE0] p-4" id="entry-more">
        <summary className="cursor-pointer text-lg font-bold">{t("morePart")}<span className="block text-sm font-normal text-[#56616D]">{t("moreHint")}</span></summary>
        <div className={grid}>
          <PhotoPick defaultValue={photo} error={errors.photo} />
          {text("birthRegNo", { inputMode: "numeric", max: 30, placeholder: ta("birthRegPlaceholder") })}
          {choice("bloodGroup", BLOOD_GROUPS.map((b) => ({ value: b, label: b.replace("_POS", "+").replace("_NEG", "−") })), { first: tf("unknown") })}
          {text("fatherNid", { inputMode: "numeric", max: 25 })}
          <OccupationSelect name="fatherOccupation" text={t("fields.fatherOccupation")} value={v.fatherOccupation} error={errors.fatherOccupation} />
          {text("motherNid", { inputMode: "numeric", max: 25 })}
          <OccupationSelect name="motherOccupation" text={t("fields.motherOccupation")} value={v.motherOccupation} error={errors.motherOccupation} />
        </div>
      </details>
      <p className="max-w-[68ch] text-sm text-[#2E3A46]" lang={bn ? "bn" : "en"}>{t("declaration")}</p>
    </div>
  );
}
