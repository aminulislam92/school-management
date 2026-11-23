"use client";

// The parents' online application (T6.9), one step at a time: the class, the child, the SSC
// result (class 11-12 only), the parents, then a review before submitting. "Save and continue"
// checks the step by the same rules as the server (checkStep) and keeps what was typed in this
// browser, so a parent who leaves can carry on later; a successful submit clears it.
// All steps stay in the one <form> (later ones only hidden), so the submit sends everything.
import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, Check, Pencil, RotateCcw, Send } from "lucide-react";
import type { ApplyState } from "@/server/admission/apply-actions";
import { applySteps, checkStep, HONEYPOT, SSC_BOARDS, STEP_FIELDS, stepOf, type ApplyStep, type FormNeeds } from "@/server/admission/admission-schema";
import { type ClassRule, offerFor, type OfferedElective } from "@/server/services/electives";
import { GENDERS, RELIGIONS } from "@/server/students/admission-schema";
import { ParentsStep } from "./parents-step";
import { PhotoPick } from "./photo-pick";
import { PlacePick } from "./place-pick";
import { SubjectPick } from "./subject-pick";
import { field, label } from "./site-form";

export type ApplySeat = {
  id: number; classId: number; className: string; seats: number; fee: string; selection: string; phase: string; needs: FormNeeds;
  ageHint: string | null; minAge: number | null; maxAge: number | null; ageDay: string;
};
export type ApplyGroup = { id: number; name: string };
type Draft = { values: Record<string, string>; step: ApplyStep };

// What was typed, kept in this browser between visits (never required: private windows throw).
const draftKey = (circularId: number) => `admission-draft:${circularId}`;
const readDraft = (circularId: number): string | null => {
  try {
    return window.localStorage.getItem(draftKey(circularId));
  } catch {
    return null;
  }
};
const writeDraft = (circularId: number, d: Draft | null) => {
  try {
    if (d) window.localStorage.setItem(draftKey(circularId), JSON.stringify(d));
    else window.localStorage.removeItem(draftKey(circularId));
  } catch {
    /* nothing kept; the form still works */
  }
};
const noSubscribe = () => () => {};

/** T10.9: the classes' elective subjects and rules (public: names and codes). */
export type ApplySubjects = { electives: OfferedElective[]; rules: ClassRule[] };

export function ApplyForm({ circularId, action, seats, groups, subjects }: { circularId: number; action: (prev: ApplyState, f: FormData) => Promise<ApplyState>; seats: ApplySeat[]; groups: ApplyGroup[]; subjects: ApplySubjects }) {
  const t = useTranslations("apply");
  const tf = useTranslations("admissionForm");
  const format = useFormatter();
  const bnLocale = useLocale() === "bn";
  const [state, formAction, pending] = useActionState(action, {});
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state.token) return;
    writeDraft(circularId, null);
    router.push(`/admission/a/${state.token}?new=1`);
  }, [state.token, router, circularId]);

  // A draft from an earlier visit (read after hydration; the server renders without it).
  const stored = useSyncExternalStore(noSubscribe, () => readDraft(circularId), () => null);
  const [loaded, setLoaded] = useState<{ values: Record<string, string>; at: number } | null>(null);
  const [dismissed, setDismissed] = useState(false);
  // the newest of: a draft just loaded, or the server's answer
  const v = loaded && (!state.at || state.at < loaded.at) ? loaded.values : (state.values ?? {});

  const openSeats = seats.filter((s) => s.phase === "open");
  const [picked, setPicked] = useState<number | null>(null);
  const chosenId = picked ?? (v.seatId ? Number(v.seatId) : openSeats.length === 1 ? openSeats[0].id : null);
  const chosen = seats.find((s) => s.id === chosenId) ?? null;
  const needs = chosen?.needs ?? { prevSchool: false, group: false, ssc: false };
  const steps = applySteps(chosen?.needs ?? null);
  // T10.9: the group as picked now (the subjects follow it), and what this class and group offer
  const [pickedGroup, setPickedGroup] = useState<string | null>(null);
  const groupNow = needs.group ? (pickedGroup ?? v.groupId ?? "") : "";
  const subjectsFor = (g: number | null) => (chosen ? offerFor(subjects.electives, subjects.rules, chosen.classId, g) : null);
  const offerNow = chosen && (!needs.group || groupNow) ? subjectsFor(groupNow ? Number(groupNow) : null) : null;

  const [step, setStep] = useState<ApplyStep>("class");
  const [review, setReview] = useState<Record<string, string>>({});
  const [listText, setListText] = useState<Record<string, string>>({}); // what each list showed, for the review
  // errors found on this side, per step; the server's next answer replaces them
  const [checked, setChecked] = useState<{ at: number | undefined; errors: Record<string, string>; keys: string[] }>({ at: undefined, errors: {}, keys: [] });
  // A failed save sends the parent back to the first step with an error (state from props, in render).
  const [seenAt, setSeenAt] = useState(state.at);
  if (state.at !== seenAt) {
    setSeenAt(state.at);
    const back = state.errors ? stepOf(state.errors, steps) : null;
    if (back) setStep(back);
  }
  const fresh = checked.at === state.at;
  const errors = { ...Object.fromEntries(Object.entries(state.errors ?? {}).filter(([k]) => !(fresh && checked.keys.includes(k)))), ...(fresh ? checked.errors : {}) };

  const at = Math.max(0, steps.indexOf(step));
  const go = (s: ApplyStep) => {
    setStep(s);
    formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const values = () => Object.fromEntries([...new FormData(formRef.current!).entries()].filter(([k]) => k !== HONEYPOT).map(([k, x]) => [k, String(x)]));

  function next() {
    const f = new FormData(formRef.current!);
    const rule = chosen ? { needs: chosen.needs, minAge: chosen.minAge, maxAge: chosen.maxAge, day: chosen.ageDay, groupIds: groups.map((g) => g.id), subjectsFor } : null;
    const found = checkStep(f, step, rule, new Date());
    const keys = step === "review" ? [] : [...STEP_FIELDS[step]];
    const before = fresh ? checked : { errors: {}, keys: [] as string[] };
    setChecked({
      at: state.at,
      errors: { ...Object.fromEntries(Object.entries(before.errors).filter(([k]) => !keys.includes(k))), ...found },
      keys: [...new Set([...before.keys, ...keys])],
    });
    if (Object.keys(found).length) return;
    const to = steps[at + 1];
    const now = values();
    writeDraft(circularId, { values: now, step: to });
    if (to === "review") {
      setReview(now);
      const texts: Record<string, string> = {};
      formRef.current!.querySelectorAll("select").forEach((el) => {
        if (el.value) texts[el.name] = el.selectedOptions[0]?.text ?? el.value;
      });
      setListText(texts);
    }
    go(to);
  }

  function restore(raw: string) {
    try {
      const d = JSON.parse(raw) as Draft;
      setLoaded({ values: d.values, at: Date.now() });
      setPicked(d.values.seatId ? Number(d.values.seatId) : null);
      const s = d.step === "review" ? "parents" : d.step; // the review is rebuilt from what's shown now
      setStep(applySteps(seats.find((x) => String(x.id) === d.values.seatId)?.needs ?? null).includes(s) ? s : "class");
    } catch {
      writeDraft(circularId, null);
    }
    setDismissed(true);
  }

  const bad = (k: string) => !!errors[k];
  const err = (k: string) => errors[k] && <p className="mt-1 text-sm text-[#B42318]" role="alert" data-error={k}>{t(`errors.${errors[k]}`)}</p>;
  const text = (k: string, opts: { type?: string; inputMode?: "numeric" | "tel" | "decimal"; placeholder?: string; autoComplete?: string; max?: number; label?: string; hint?: string | null } = {}) => (
    <div>
      <label htmlFor={k} className={label}>{opts.label ?? t(`fields.${k}`)}</label>
      <input id={k} name={k} type={opts.type ?? "text"} inputMode={opts.inputMode} placeholder={opts.placeholder} autoComplete={opts.autoComplete ?? "off"} maxLength={opts.max ?? 150} defaultValue={v[k]} aria-invalid={bad(k)} className={field} />
      {opts.hint && <p className="mt-1 text-sm text-[#56616D]" data-hint={k}>{opts.hint}</p>}
      {err(k)}
    </div>
  );
  const choice = (k: string, list: readonly (string | number)[], labelOf: (x: string) => string, onChange?: (x: string) => void) => (
    <div>
      <label htmlFor={k} className={label}>{t(`fields.${k}`)}</label>
      <select id={k} name={k} defaultValue={v[k] ?? ""} aria-invalid={bad(k)} className={field} onChange={onChange && ((e) => onChange(e.target.value))}>
        <option value="">{t("pick")}</option>
        {list.map((x) => <option key={x} value={x}>{labelOf(String(x))}</option>)}
      </select>
      {err(k)}
    </div>
  );
  const heading = "text-lg font-bold";
  const panel = (s: ApplyStep) => ({ hidden: step !== s, "data-step": s });

  const subjectName = (id: number) => {
    const e = subjects.electives.find((x) => x.id === id);
    return e ? `${e.code} ${bnLocale ? e.nameBn : e.nameEn}` : String(id);
  };
  // the review: what will be sent, in plain words
  const shown = (k: string, x: string | undefined) => {
    if (k.endsWith("Dead")) return x === "on" ? t("parent.dead") : t("parent.alive");
    if (!x) return "—";
    if (k === "gender") return tf(`genders.${x}`);
    if (k === "religion") return tf(`religions.${x}`);
    if (k === "guardianRelation") return tf(`relations.${x}`);
    if (k === "groupId") return groups.find((g) => String(g.id) === x)?.name ?? x;
    if (k === "electiveSubjectIds" || k === "optionalSubjectId") return x.split(",").map((id) => subjectName(Number(id))).join(", ");
    if (k === "sscBoard") return t(`boards.${x}`);
    return x;
  };
  const row = (key: string, name: string, value: React.ReactNode) => (
    <div key={key} className="grid grid-cols-[minmax(7rem,10rem)_1fr] gap-2 border-b border-[#E2E6EA] py-1.5 text-sm last:border-0">
      <dt className="text-[#56616D]">{name}</dt>
      <dd className="break-words font-medium">{value}</dd>
    </div>
  );
  // an address as one line, from what the lists showed and what was typed
  const placeLine = (side: "present" | "permanent") => {
    const r = (p: string) => review[`${side}.${p}`]?.trim() ?? "";
    const po = r("postOffice") ? `${t("place.postOffice")}: ${r("postOffice")}${r("postCode") ? ` - ${r("postCode")}` : ""}` : "";
    return [r("village"), po, listText[`${side}.union`], listText[`${side}.upazila`], listText[`${side}.district`]].filter(Boolean).join(", ") || "—";
  };
  const reviewRows = (s: "child" | "ssc" | "parents" | "address") => {
    if (s === "address") {
      return [
        row("present", t("place.present"), placeLine("present")),
        row("permanent", t("place.permanent"), review.sameAddress === "on" ? t("place.same") : placeLine("permanent")),
      ];
    }
    if (s === "parents") {
      const g = review.guardianRelation;
      const keys = STEP_FIELDS.parents.filter((k) => !k.startsWith("guardian") || k === "guardianRelation" || g === "OTHER");
      return keys.filter((k) => !(k in review) || review[k] || k.endsWith("Dead") || k.endsWith("Name")).map((k) =>
        row(k, k === "guardianRelation" || k === "phone" || k === "guardianName" || k === "guardianLabel" ? t(`fields.${k}`) : t(`parent.review.${k}`), k === "guardianRelation" && g === "OTHER" ? t("parent.someoneElse") : shown(k, review[k])),
      );
    }
    return STEP_FIELDS[s].filter((k) => (k !== "groupId" || needs.group) && k !== "photo" && (!k.endsWith("SubjectIds") && k !== "optionalSubjectId" ? true : !!offerNow?.offered.length && (k !== "optionalSubjectId" || !!review[k]))).map((k) =>
      row(k, k === "prevSchool" && needs.prevSchool ? t("fields.prevSchoolRequired") : k === "prevClass" && needs.prevSchool ? t("fields.prevClassRequired") : t(`fields.${k}`), shown(k, review[k])),
    );
  };

  const primary = "inline-flex h-12 items-center gap-2 bg-[var(--site-main)] px-6 text-lg font-semibold text-white hover:bg-[var(--site-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)] disabled:opacity-60";
  const quiet = "inline-flex h-12 items-center gap-2 border border-[#AEB7C0] px-5 font-medium text-[#2E3A46] hover:bg-[#F1F3F5]";

  return (
    <form
      ref={formRef} action={formAction} className="scroll-mt-6 space-y-6" id="apply-form" noValidate
      onKeyDown={(e) => {
        // Enter in a field means "next", not "submit", until the review
        if (e.key === "Enter" && step !== "review" && (e.target as HTMLElement).tagName !== "TEXTAREA") {
          e.preventDefault();
          next();
        }
      }}
    >
      {/* only on arrival: once the parent starts, what they save is their draft */}
      {stored && !dismissed && !state.at && step === "class" && picked === null && (
        <div className="flex flex-wrap items-center gap-3 border-l-4 border-[var(--site-main)] bg-[var(--site-tint)] p-3 text-sm" id="draft-found">
          <span className="min-w-0 flex-1">{t("draftFound")}</span>
          <button type="button" onClick={() => restore(stored)} className="font-semibold text-[var(--site-main)] underline underline-offset-4" id="draft-continue">{t("draftContinue")}</button>
          <button type="button" onClick={() => { writeDraft(circularId, null); setDismissed(true); }} className="text-[#56616D] underline underline-offset-4" id="draft-discard">{t("draftDiscard")}</button>
        </div>
      )}

      {/* Where the parent is: the steps in order; done ones can be opened again */}
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-2" aria-label={t("stepsLabel")} id="apply-steps">
        {steps.map((s, i) => {
          const done = i < at;
          return (
            <li key={s} className="flex items-center gap-1">
              <button
                type="button" disabled={!done} onClick={() => go(s)} aria-current={s === step ? "step" : undefined} data-goto={s}
                className={`flex items-center gap-2 px-1.5 py-1 text-sm ${s === step ? "font-bold text-[#17212B]" : done ? "text-[var(--site-main)] hover:underline" : "text-[#8A949E]"}`}
              >
                <span className={`grid size-7 shrink-0 place-items-center rounded-full border-2 text-sm font-bold ${s === step ? "border-[var(--site-main)] bg-[var(--site-main)] text-white" : done ? "border-[var(--site-main)] text-[var(--site-main)]" : "border-[#C3CAD1]"}`}>
                  {done ? <Check className="size-4" /> : format.number(i + 1)}
                </span>
                <span className={s === step ? "" : "hidden sm:inline"}>{t(`steps.${s}`)}</span>
              </button>
              {i < steps.length - 1 && <span className="h-px w-3 bg-[#C3CAD1] sm:w-5" aria-hidden />}
            </li>
          );
        })}
      </ol>

      {state.error && step !== "review" && Object.keys(errors).length > 0 && (
        <p role="alert" className="border-l-4 border-[#B42318] bg-[#FEF3F2] p-3 text-sm text-[#7A271A]" id="apply-error">
          {state.error !== "fields" ? t(`applyErrors.${state.error}`) : t("fixErrors")}
        </p>
      )}

      <div key={`${state.at ?? 0}-${loaded?.at ?? 0}`}>
        <fieldset className="space-y-3" {...panel("class")}>
          <legend className={heading}>{t("pickClass")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {seats.map((s) => {
              const open = s.phase === "open";
              return (
                <label key={s.id} className={`flex items-start gap-3 border p-3 ${open ? "cursor-pointer border-[#AEB7C0] has-checked:border-[var(--site-main)] has-checked:bg-[var(--site-tint)] has-focus-visible:ring-2 has-focus-visible:ring-[var(--site-main)]/40" : "cursor-not-allowed border-[#E2E6EA] bg-[#F7F8F9] text-[#8A949E]"}`} data-seat-phase={s.phase}>
                  <input type="radio" name="seatId" value={s.id} disabled={!open} defaultChecked={open && s.id === chosenId} onChange={() => setPicked(s.id)} className="mt-1 size-4 accent-[var(--site-main)]" />
                  <span>
                    <span className="block font-semibold">{s.className}</span>
                    <span className="block text-sm">{open ? t("seatLine", { seats: s.seats, fee: s.fee, how: t(`selections.${s.selection}`) }) : t(`phases.${s.phase}`)}</span>
                    {open && s.ageHint && <span className="block text-sm text-[#56616D]">{s.ageHint}</span>}
                  </span>
                </label>
              );
            })}
          </div>
          {err("seatId")}
        </fieldset>

        <fieldset className="space-y-4" {...panel("child")}>
          <legend className={heading}>{t("childTitle")}{chosen && <span className="ml-2 text-base font-normal text-[#56616D]">· {chosen.className}</span>}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <PhotoPick defaultValue={v.photo} error={errors.photo} />
            {text("nameBn", { placeholder: t("nameBnPlaceholder"), max: 100 })}
            {text("nameEn", { placeholder: t("nameEnPlaceholder"), max: 100 })}
            {text("dateOfBirth", { type: "date", hint: chosen?.ageHint })}
            {text("birthRegNo", { inputMode: "numeric", placeholder: t("birthRegPlaceholder"), max: 30 })}
            {choice("gender", GENDERS, (x) => tf(`genders.${x}`))}
            {choice("religion", RELIGIONS, (x) => tf(`religions.${x}`))}
            {text("prevSchool", { label: needs.prevSchool ? t("fields.prevSchoolRequired") : undefined })}
            {text("prevClass", { max: 50, label: needs.prevSchool ? t("fields.prevClassRequired") : undefined })}
            {needs.group && choice("groupId", groups.map((g) => g.id), (id) => groups.find((g) => g.id === Number(id))?.name ?? id, setPickedGroup)}
            {offerNow && offerNow.offered.length > 0 ? (
              // a new class, group, draft or answer from the server starts the boxes again
              <SubjectPick
                key={`${chosenId}:${groupNow}:${loaded?.at ?? 0}:${state.at ?? 0}`}
                offered={offerNow.offered} rule={offerNow.rule}
                initialIds={v.groupId === groupNow || !needs.group ? (v.electiveSubjectIds ?? "") : ""} initialFourth={v.optionalSubjectId ?? ""}
                error={err}
              />
            ) : (
              <>
                <input type="hidden" name="electiveSubjectIds" value="" />
                <input type="hidden" name="optionalSubjectId" value="" />
              </>
            )}
          </div>
        </fieldset>

        {needs.ssc && (
          <fieldset className="space-y-4" id="ssc-fields" {...panel("ssc")}>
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

        <fieldset className="space-y-4" {...panel("parents")}>
          <legend className={heading}>{t("parentsTitle")}</legend>
          <ParentsStep v={v} errors={errors} />
        </fieldset>

        <fieldset className="space-y-6" {...panel("address")}>
          <legend className={heading}>{t("addressTitle")}</legend>
          <AddressStep v={v} errors={errors} />
        </fieldset>
      </div>

      {step === "review" && (
        <section aria-labelledby="review-title" className="space-y-4" data-step="review" id="apply-review">
          <h3 id="review-title" className={heading}>{t("reviewTitle")}</h3>
          <p className="text-sm text-[#2E3A46]">{t("reviewHint")}</p>
          {state.error && state.error !== "fields" && (
            <p role="alert" className="border-l-4 border-[#B42318] bg-[#FEF3F2] p-3 text-sm text-[#7A271A]" id="apply-error">{t(`applyErrors.${state.error}`)}</p>
          )}
          {(["class", "child", ...(needs.ssc ? (["ssc"] as const) : []), "parents", "address"] as const).map((s) => (
            <div key={s} className="border border-[#D5DBE0] p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="font-semibold">{t(`steps.${s}`)}</h4>
                <button type="button" onClick={() => go(s)} className="inline-flex items-center gap-1 text-sm text-[var(--site-main)] underline underline-offset-4" data-edit={s}><Pencil className="size-3.5" />{t("edit")}</button>
              </div>
              <dl>
                {s === "child" && review.photo && (
                  // eslint-disable-next-line @next/next/no-img-element -- the data URL picked in this browser
                  <img src={review.photo} alt={t("photoAlt")} className="mb-2 h-32 w-24 border border-[#D5DBE0] object-cover" />
                )}
                {s === "class" ? (
                  <div className="grid grid-cols-[minmax(7rem,10rem)_1fr] gap-2 py-1.5 text-sm">
                    <dt className="text-[#56616D]">{t("class")}</dt>
                    <dd className="font-medium">{chosen ? `${chosen.className} · ${t("seatLine", { seats: chosen.seats, fee: chosen.fee, how: t(`selections.${chosen.selection}`) })}` : "—"}</dd>
                  </div>
                ) : reviewRows(s)}
              </dl>
            </div>
          ))}
          <p className="max-w-[68ch] text-sm text-[#2E3A46]">{t("declaration")}</p>
        </section>
      )}

      {/* Hidden from people; a bot that fills it is turned away (T6.9). */}
      <div aria-hidden className="absolute left-[-10000px] top-auto size-px overflow-hidden">
        <label htmlFor={HONEYPOT}>Website</label>
        <input id={HONEYPOT} name={HONEYPOT} tabIndex={-1} autoComplete="off" />
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-[#E2E6EA] pt-6">
        {at > 0 && (
          <button type="button" onClick={() => go(steps[at - 1])} className={quiet} id="apply-back"><ArrowLeft className="size-5" />{t("back")}</button>
        )}
        {step === "review" ? (
          // different keys: React must not turn the clicked "next" button into this submit button (the click would submit)
          <button key="submit" type="submit" disabled={pending || !!state.token} id="apply-submit" className={primary}>
            <Send className="size-5" />{pending || state.token ? t("sending") : t("submit")}
          </button>
        ) : (
          <button key="next" type="button" onClick={next} id="apply-next" className={primary}>
            {steps[at + 1] === "review" ? t("saveReview") : t("saveNext")}<ArrowRight className="size-5" />
          </button>
        )}
        {stored && dismissed && step === "class" && (
          <button type="button" onClick={() => { writeDraft(circularId, null); setLoaded({ values: {}, at: Date.now() }); setPicked(null); }} className="inline-flex items-center gap-1 text-sm text-[#56616D] underline underline-offset-4" id="draft-start-over">
            <RotateCcw className="size-3.5" />{t("startOver")}
          </button>
        )}
      </div>
      <p className="text-xs text-[#56616D]">{t("draftNote")}</p>
    </form>
  );
}

/** Both addresses; "same as present" hides the second (kept uncontrolled: defaultChecked + onChange). */
function AddressStep({ v, errors }: { v: Record<string, string>; errors: Record<string, string> }) {
  const t = useTranslations("apply");
  const [same, setSame] = useState(v.sameAddress === "on");
  return (
    <>
      <div className="space-y-3">
        <h4 className="font-semibold">{t("place.present")}</h4>
        <PlacePick side="present" values={v} errors={errors} />
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold">{t("place.permanent")}</h4>
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name="sameAddress" defaultChecked={same} onChange={(e) => setSame(e.target.checked)} className="size-4 accent-[var(--site-main)]" id="same-address" />
            {t("place.same")}
          </label>
        </div>
        {!same && <PlacePick side="permanent" values={v} errors={errors} />}
      </div>
    </>
  );
}
