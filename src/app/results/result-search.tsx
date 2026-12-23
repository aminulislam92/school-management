"use client";

// The result search form and what it finds (page.tsx). The section box shows only when the chosen
// result has more than one section. The answer comes back from lookupResultAction with a new sum
// each time; the found result replaces the form, with "search again" and, when the school shows
// marks, the marksheet PDF. Printing prints just the result card.
import { useActionState, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { FileText, Printer, RotateCcw, Search } from "lucide-react";
import { lookupResultAction, type Captcha, type LookupState } from "@/server/results/public-results-actions";

type Choice = { id: number; label: string; sections: { id: number; name: string }[] };

const field = "h-11 w-full min-w-0 border border-[#C9D1D9] bg-white px-3 text-base outline-none focus:border-[var(--site-main)] focus:ring-2 focus:ring-[var(--site-main)]/25 aria-[invalid=true]:border-[#B42318]";
const label = "mb-1 block text-sm font-medium text-[#2E3A46]";

export function ResultSearch({ choices, picked, needDob, captcha }: { choices: Choice[]; picked: number | null; needDob: boolean; captcha: Captcha }) {
  const t = useTranslations("site.results");
  const [state, action, pending] = useActionState<LookupState, FormData>(lookupResultAction, { captcha });
  const [batch, setBatch] = useState(String(state.values?.batch ?? picked ?? ""));
  const [again, setAgain] = useState(0); // "search again": back to the form, the same choices kept
  const sections = choices.find((c) => String(c.id) === batch)?.sections ?? [];
  const showing = state.result && again !== state.at;
  const bad = (k: "batch" | "roll" | "dob" | "answer") => !!state.errors?.[k];

  if (showing) return <ResultCard state={state} onAgain={() => setAgain(state.at ?? 0)} />;

  return (
    <form action={action} className="mt-6 max-w-2xl space-y-4 border border-[#D5DBE1] bg-[#FAFBFC] p-4 sm:p-6" id="result-search" noValidate>
      <input type="hidden" name="token" value={state.captcha.token} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="rs-batch" className={label}>{t("result")}</label>
          <select id="rs-batch" name="batch" value={batch} onChange={(e) => setBatch(e.target.value)} className={field} aria-invalid={bad("batch")}>
            {choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        {sections.length > 1 && (
          <div>
            <label htmlFor="rs-section" className={label}>{t("section")}</label>
            <select id="rs-section" name="section" key={batch} defaultValue={state.values?.batch === batch ? state.values?.section : ""} className={field}>
              <option value="">{t("anySection")}</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        )}
        <div key={`roll${state.at ?? 0}`}>
          <label htmlFor="rs-roll" className={label}>{t("roll")}</label>
          <input id="rs-roll" name="roll" defaultValue={state.values?.roll} inputMode="numeric" autoComplete="off" maxLength={6} className={field} aria-invalid={bad("roll")} aria-describedby={bad("roll") ? "rs-roll-error" : undefined} />
          {bad("roll") && <p id="rs-roll-error" className="mt-1 text-sm text-[#B42318]">{t("errors.roll")}</p>}
        </div>
        {needDob && (
          <div key={`dob${state.at ?? 0}`}>
            <label htmlFor="rs-dob" className={label}>{t("dob")}</label>
            <input id="rs-dob" name="dob" type="date" defaultValue={state.values?.dob} max="2030-12-31" className={field} aria-invalid={bad("dob")} aria-describedby={bad("dob") ? "rs-dob-error" : undefined} />
            {bad("dob") && <p id="rs-dob-error" className="mt-1 text-sm text-[#B42318]">{t("errors.dob")}</p>}
          </div>
        )}
        <div key={`ans${state.at ?? 0}`}>
          <label htmlFor="rs-answer" className={label}>{t("sum", { a: state.captcha.a, b: state.captcha.b })}</label>
          <input id="rs-answer" name="answer" inputMode="numeric" autoComplete="off" maxLength={3} className={field} aria-invalid={bad("answer")} aria-describedby={bad("answer") ? "rs-answer-error" : undefined} />
          {bad("answer") && <p id="rs-answer-error" className="mt-1 text-sm text-[#B42318]">{t("errors.answer")}</p>}
        </div>
      </div>
      {state.error && state.error !== "answer" && (
        <p role="alert" className="border-l-4 border-[#B42318] bg-[#FEF3F2] px-3 py-2 text-sm text-[#7A271A]" id="result-search-error">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <button type="submit" disabled={pending} className="inline-flex h-11 items-center gap-2 bg-[var(--site-main)] px-6 font-semibold text-white hover:bg-[var(--site-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)] disabled:opacity-60" id="result-search-go">
        <Search className="size-4" aria-hidden />
        {pending ? t("searching") : t("search")}
      </button>
    </form>
  );
}

function ResultCard({ state, onAgain }: { state: LookupState; onAgain: () => void }) {
  const t = useTranslations("site.results");
  const format = useFormatter();
  const bn = useLocale() === "bn";
  const r = state.result!;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const num = (n: number) => format.number(n, { maximumFractionDigits: 2 });
  const gpa = (n: number) => format.number(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const marks = r.total !== null;
  const main = r.subjects.filter((s) => !s.extra);
  const extra = r.subjects.filter((s) => s.extra);
  const examName = [name(r.exam.class), r.exam.kind === "FINAL" ? t("final") : r.exam.name, r.exam.session].filter(Boolean).join(" · ");

  const rows = (list: typeof r.subjects) =>
    list.map((s) => (
      <tr key={s.code} className={s.failed ? "text-[#B42318]" : undefined}>
        <td className="py-2 pr-2 font-mono text-xs text-[#56616D]">{s.code}</td>
        <td className="py-2 pr-2">{name(s)}{s.fourth && <span className="text-[#56616D]"> ({t("fourth")})</span>}</td>
        {marks && <td className="py-2 pr-2 text-right tabular-nums">{s.absent ? t("absent") : s.missing ? "—" : `${num(s.obtained!)}/${num(s.full!)}`}</td>}
        <td className="py-2 pr-2 text-center font-semibold">{s.absent ? t("absent") : s.letter}</td>
        <td className="py-2 text-right tabular-nums">{s.point === null ? "—" : gpa(s.point)}</td>
      </tr>
    ));

  return (
    <div className="mt-6 max-w-3xl" id="result-found">
      <article className="border-2 border-[var(--site-main)] print:border-black" aria-labelledby="result-name">
        <header className="bg-[var(--site-tint)] p-4 sm:p-5">
          <p className="text-sm text-[#2E3A46]">{examName}</p>
          <h2 id="result-name" className="mt-1 text-2xl font-bold">{name(r.student)}</h2>
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <div><dt className="inline text-[#56616D]">{t("studentId")}: </dt><dd className="inline font-mono">{r.student.studentCode}</dd></div>
            <div><dt className="inline text-[#56616D]">{t("section")}: </dt><dd className="inline">{r.student.section}</dd></div>
            <div><dt className="inline text-[#56616D]">{t("roll")}: </dt><dd className="inline">{num(r.student.roll)}</dd></div>
            {r.student.group && <div><dt className="inline text-[#56616D]">{t("group")}: </dt><dd className="inline">{name(r.student.group)}</dd></div>}
          </dl>
        </header>
        <div className="grid grid-cols-2 gap-px bg-[#D5DBE1] sm:grid-cols-4" id="result-summary">
          <Fact label={t("gpa")} value={r.graded ? gpa(r.gpa) : "—"} big />
          <Fact label={t("grade")} value={r.letter} big />
          <Fact label={t("outcome")} value={r.passed ? t("passed") : t("failedN", { n: r.failedSubjects })} tone={r.passed ? "good" : "bad"} />
          <Fact label={t("merit")} value={r.merit ? `${num(r.merit)}${r.sectionMerit ? ` (${t("inSection", { n: r.sectionMerit })})` : ""}` : "—"} />
        </div>
        <div className="overflow-x-auto p-4 sm:p-5">
          <table className="w-full text-sm" id="result-subjects">
            <thead className="border-b-2 border-[var(--site-main)] text-left text-xs text-[#56616D]">
              <tr>
                <th scope="col" className="pb-2 pr-2 font-medium">{t("code")}</th>
                <th scope="col" className="pb-2 pr-2 font-medium">{t("subject")}</th>
                {marks && <th scope="col" className="pb-2 pr-2 text-right font-medium">{t("marks")}</th>}
                <th scope="col" className="pb-2 pr-2 text-center font-medium">{t("grade")}</th>
                <th scope="col" className="pb-2 text-right font-medium">{t("point")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EA]">{rows(main)}</tbody>
            {extra.length > 0 && (
              <tbody className="divide-y divide-[#E2E6EA] text-[#56616D]">
                <tr><th colSpan={marks ? 5 : 4} scope="rowgroup" className="pb-1 pt-4 text-left text-xs font-medium">{t("extra")}</th></tr>
                {rows(extra)}
              </tbody>
            )}
            {marks && (
              <tfoot className="border-t-2 border-[#D5DBE1] font-semibold">
                <tr><td colSpan={2} className="pt-2">{t("total")}</td><td className="pt-2 text-right tabular-nums">{num(r.total!)}/{num(r.fullMarks!)}</td><td colSpan={2} /></tr>
              </tfoot>
            )}
          </table>
        </div>
      </article>
      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        {state.marksheet && (
          <a href={`/results/marksheet/${state.marksheet}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 bg-[var(--site-main)] px-5 font-semibold text-white hover:bg-[var(--site-deep)]" id="result-marksheet">
            <FileText className="size-4" aria-hidden />{t("marksheet")}
          </a>
        )}
        <button type="button" onClick={() => window.print()} className="inline-flex h-11 items-center gap-2 border-2 border-[var(--site-main)] px-5 font-medium text-[var(--site-main)] hover:bg-[var(--site-tint)]">
          <Printer className="size-4" aria-hidden />{t("print")}
        </button>
        <button type="button" onClick={onAgain} className="inline-flex h-11 items-center gap-2 px-3 font-medium text-[#2E3A46] hover:underline" id="result-again">
          <RotateCcw className="size-4" aria-hidden />{t("again")}
        </button>
      </div>
    </div>
  );
}

function Fact({ label, value, big, tone }: { label: string; value: string; big?: boolean; tone?: "good" | "bad" }) {
  return (
    <div className="bg-white px-4 py-3">
      <p className="text-xs text-[#56616D]">{label}</p>
      <p className={`${big ? "text-2xl" : "text-base"} font-bold ${tone === "good" ? "text-[#067647]" : tone === "bad" ? "text-[#B42318]" : ""}`}>{value}</p>
    </div>
  );
}
