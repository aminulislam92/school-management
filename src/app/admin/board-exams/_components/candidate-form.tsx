"use client";

// One irregular board candidate's details (add and edit): the board's own facts (kind, the year
// last sat, roll, registration), the subjects they sit, the section they sit the school's exams
// with, and the school's form fill-up fee. The board's limits show live as warnings (they change
// every year, so they never stop the save). Selects, radios and ticks stay uncontrolled
// (defaultValue / defaultChecked + onChange, CLAUDE.md "Forms").
import { useActionState, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import type { BoardCandidateKind } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "cn";
import type { CandidateFormState } from "@/server/board/board-actions";
import { candidateFee, candidateWarnings, CANDIDATE_KINDS, sitsAll } from "@/server/services/board";

type Named = { nameBn: string; nameEn: string };
export type FormSubject = Named & { id: number; code: string; type: string; old?: boolean };
type Values = Record<string, string | string[]>;

const selectClass = "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function CandidateForm({
  action, mode, sections, subjects, fourthId, rules, initial,
}: {
  action: (prev: CandidateFormState, f: FormData) => Promise<CandidateFormState>;
  mode: "add" | "edit";
  sections: { id: number; name: string }[];
  subjects: FormSubject[];
  fourthId: number | null;
  rules: Partial<Record<BoardCandidateKind, { amount: string; perSubject: string }>>;
  initial: Values;
}) {
  const t = useTranslations("boardExams");
  const te = useTranslations("boardExams.errors");
  const bn = useLocale() === "bn";
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  const v: Values = state.values ?? initial;
  const one = (k: string) => [v[k] ?? ""].flat()[0] ?? "";
  const errors = state.errors ?? {};

  const [kind, setKind] = useState<BoardCandidateKind>((one("kind") || "FAILED") as BoardCandidateKind);
  const [all, setAll] = useState(one("allSubjects") === "on");
  const [oldList, setOldList] = useState(one("oldList") === "on");
  const [ticked, setTicked] = useState<number[]>([v.subjectIds ?? []].flat().map(Number));
  const [prevYear, setPrevYear] = useState(one("prevYear"));
  const [examYear, setExamYear] = useState(one("examYear"));
  const [regNo, setRegNo] = useState(one("regNo"));
  const fee = useRef<HTMLInputElement>(null);
  const feeTouched = useRef(mode === "edit");

  // every subject of the current curriculum, without a list (unless on the old one, T8.8)
  const everything = !oldList && (sitsAll(kind) || all);
  // the fee: a kind that sits everything pays the whole amount, also on the old curriculum
  const whole = (k: BoardCandidateKind, allNow: boolean, oldNow: boolean) => sitsAll(k) || (allNow && !oldNow);
  const suggested = candidateFee(rules[kind] ?? null, whole(kind, all, oldList), ticked.length);
  // the fee follows the rule until it is typed over
  const follow = (k: BoardCandidateKind, allNow: boolean, n: number, oldNow = oldList) => {
    if (!feeTouched.current && fee.current) fee.current.value = candidateFee(rules[k] ?? null, whole(k, allNow, oldNow), n);
  };
  const current = subjects.filter((s) => !s.old);
  const old = subjects.filter((s) => s.old);
  const year = (s: string) => (/^\d{4}$/.test(s) ? Number(s) : null);
  const warnings = candidateWarnings({ kind, examYear: year(examYear) ?? 0, prevYear: year(prevYear), allSubjects: everything, subjectIds: ticked, fourthId, regNo: regNo.trim() || null });
  const name = (x: Named) => (bn ? x.nameBn : x.nameEn);
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });

  const err = (k: string) => errors[k] && <p className="text-sm text-destructive" data-error={k}>{te.has(errors[k]) ? te(errors[k]) : errors[k]}</p>;
  const text = (k: string, label: string, o: { placeholder?: string; inputMode?: "numeric" | "decimal"; onChange?: (s: string) => void; hint?: string } = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} name={k} defaultValue={one(k)} placeholder={o.placeholder} inputMode={o.inputMode} autoComplete="off" aria-invalid={!!errors[k]} onChange={(e) => o.onChange?.(e.target.value)} />
      {o.hint && <p className="text-xs text-muted-foreground">{o.hint}</p>}
      {err(k)}
    </div>
  );

  return (
    <form action={formAction} className="space-y-5" id="candidate-form" noValidate>
      <div key={state.at ?? 0} className="space-y-5">
        <Card>
          <CardHeader><CardTitle className="text-base">{t("boardPart")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t("kind")}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {CANDIDATE_KINDS.map((k) => (
                  <label key={k} className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
                    <input type="radio" name="kind" value={k} defaultChecked={kind === k} onChange={() => { setKind(k); follow(k, all, ticked.length); }} className="mt-0.5 size-4 accent-primary" />
                    <span>
                      <span className="block font-medium">{t(`kinds.${k}`)}</span>
                      <span className="block text-xs text-muted-foreground">{t(`kindHints.${k}`)}</span>
                    </span>
                  </label>
                ))}
              </div>
              {err("kind")}
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-3">
              {text("examYear", t("examYear"), { inputMode: "numeric", placeholder: "2027", onChange: setExamYear })}
              {kind !== "NOT_SAT" && kind !== "EXPELLED" ? text("prevYear", t("prevYear"), { inputMode: "numeric", placeholder: "2026", onChange: setPrevYear }) : <input type="hidden" name="prevYear" value={prevYear} />}
              {text("prevRoll", t("prevRoll"), { inputMode: "numeric" })}
              {text("regNo", t("regNo"), { inputMode: "numeric", onChange: setRegNo })}
              {text("regSession", t("regSession"), { placeholder: "2023-24" })}
              {kind === "IMPROVEMENT" && text("prevGpa", t("prevGpa"), { inputMode: "decimal", placeholder: "4.50" })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">{t("subjectsPart")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {sitsAll(kind) && !oldList ? (
              <p className="text-sm" id="sits-all">{t("sitsAllNote")}</p>
            ) : (
              !oldList && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="allSubjects" defaultChecked={all} onChange={(e) => { setAll(e.target.checked); follow(kind, e.target.checked, ticked.length); }} className="size-4 accent-primary" id="all-subjects" />
                  {t("allSubjectsChoice")}
                </label>
              )
            )}
            {old.length > 0 && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="oldList" defaultChecked={oldList} onChange={(e) => {
                    const next = e.target.checked ? ticked : ticked.filter((id) => !old.some((o) => o.id === id)); // the old ticks go with the list
                    setOldList(e.target.checked);
                    setTicked(next);
                    follow(kind, all, next.length, e.target.checked);
                  }} className="mt-0.5 size-4 accent-primary" id="old-list" />
                <span>
                  {t("oldList")}
                  <span className="block text-xs text-muted-foreground">{t("oldListHint")}</span>
                </span>
              </label>
            )}
            {!everything && (
              <div className="space-y-3" id="subject-ticks">
                {[{ key: "current", list: current }, ...(oldList ? [{ key: "old", list: old }] : [])].map((part) => (
                  <div key={part.key} className="space-y-1.5" data-part={part.key}>
                    {part.key === "old" && <p className="text-sm font-medium">{t("oldSubjects")}</p>}
                    <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                      {part.list.map((s) => (
                        <label key={s.id} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
                          <input
                            type="checkbox" name="subjectIds" value={s.id} defaultChecked={ticked.includes(s.id)} className="size-4 accent-primary" data-subject={s.code}
                            onChange={(e) => { const next = e.target.checked ? [...ticked, s.id] : ticked.filter((x) => x !== s.id); setTicked(next); follow(kind, all, next.length); }}
                          />
                          <span className="font-mono text-xs text-muted-foreground">{s.code}</span>
                          <span className="min-w-0 truncate">{name(s)}</span>
                          {s.id === fourthId && <span className="ml-auto rounded bg-muted px-1 text-xs text-muted-foreground">{t("fourth")}</span>}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {err("subjectIds")}
            <p className="text-xs text-muted-foreground">{t("subjectsHint")}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">{t("schoolPart")}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="sectionId">{t("section")}</Label>
              <select id="sectionId" name="sectionId" defaultValue={one("sectionId") || String(sections[0]?.id ?? "")} className={selectClass} aria-invalid={!!errors.sectionId}>
                {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <p className="text-xs text-muted-foreground">{t("sectionHint")}</p>
              {err("sectionId")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="feeAmount">{t("fee")}</Label>
              <Input ref={fee} id="feeAmount" name="feeAmount" defaultValue={one("feeAmount") || suggested} inputMode="decimal" aria-invalid={!!errors.feeAmount} onChange={() => { feeTouched.current = true; }} />
              <p className="text-xs text-muted-foreground" data-suggested={suggested}>{rules[kind] ? t("feeRule", { amount: taka(suggested) }) : t("feeNoRule")}</p>
              {err("feeAmount")}
            </div>
            <div className="space-y-1.5">
              {text("note", t("note"))}
            </div>
          </CardContent>
        </Card>
      </div>

      {warnings.length > 0 && (
        <div className="space-y-1 rounded-md border border-amber-500/50 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100" id="candidate-warnings">
          <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="size-4" />{t("warningsTitle")}</p>
          <ul className="list-disc pl-5">
            {warnings.map((w) => <li key={w.code} data-warning={w.code}>{t(`warnings.${w.code}`, { max: "max" in w ? w.max : 0 })}</li>)}
          </ul>
        </div>
      )}
      {state.error && state.error !== "fields" && <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive" id="candidate-error">{te.has(state.error) ? te(state.error) : state.error}</p>}
      {state.error === "fields" || (Object.keys(errors).length > 0 && !state.error) ? <p role="alert" className="text-sm text-destructive">{t("fixErrors")}</p> : null}
      {state.saved && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="candidate-saved">{t("saved")}</p>}
      <Button type="submit" size="lg" disabled={pending} id="candidate-save" className={cn(mode === "add" && "w-full sm:w-auto")}>
        {pending ? t("saving") : t(mode === "add" ? "addSave" : "save")}
      </Button>
    </form>
  );
}
