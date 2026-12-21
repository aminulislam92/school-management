"use client";

// The product website's price calculator: a slider for the number of students, and what the
// school pays a month and a year (the super admin's price per student and yearly free months).
// Under them, links to the demo school's website (every plan has one) and to the demo logins.
// The two sums roll to the new figure rather than jump (still, for visitors who asked for less
// motion); screen readers hear the student count, not every step of the roll.
import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { planPrice, STUDENTS_MAX, STUDENTS_MIN } from "@/server/product/product-site-schema";

/** Shows `target`, rolling to a new value over a quarter of a second. */
function useRolling(target: number) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const ms = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260; // 0: straight to it
    const start = performance.now();
    const begin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const p = ms ? Math.min(1, (now - start) / ms) : 1;
      const v = Math.round(begin + (target - begin) * (1 - (1 - p) ** 3));
      from.current = v;
      setShown(v);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

export function PriceCalculator({ pricePerStudent, yearFreeMonths, demo }: { pricePerStudent: number; yearFreeMonths: number; demo: string | null }) {
  const t = useTranslations("productSite.pricing");
  const format = useFormatter();
  const [n, setN] = useState(500);
  const { month, year } = planPrice(n, { pricePerStudent, yearFreeMonths });
  const shownMonth = useRolling(month);
  const shownYear = useRolling(year);
  const taka = (v: number) => `৳${format.number(v)}`;
  return (
    <div className="mt-8 rounded-2xl border border-[#DDE6E1] bg-white p-6 sm:p-8">
      <label htmlFor="price-students" className="flex flex-wrap items-baseline justify-between gap-3 text-lg">
        <span>{t("howMany")}</span>
        <b className="text-3xl text-[#0E3B2B]" aria-live="polite">{t("students", { n: format.number(n) })}</b>
      </label>
      <input
        id="price-students"
        type="range"
        min={STUDENTS_MIN}
        max={STUDENTS_MAX}
        step={10}
        value={n}
        onChange={(e) => setN(Number(e.target.value))}
        className="mt-4 h-7 w-full accent-[#0E3B2B]"
      />
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-[#DDE6E1] p-5" id="price-month">
          <p className="text-lg font-semibold">{t("monthly")}</p>
          <p className="mt-2 text-4xl font-bold text-[#0E3B2B] tabular-nums sm:text-5xl">
            {taka(shownMonth)} <span className="text-lg font-medium text-[#56616D]">{t("perMonth")}</span>
          </p>
          <p className="mt-1 text-[#56616D]">{t("monthlyNote")}</p>
        </div>
        <div className="rounded-2xl border-2 border-[#D9951A] p-5" id="price-year">
          <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {t("yearly")}
            {yearFreeMonths > 0 && <span className="rounded-full bg-[#FBF1DC] px-2.5 py-0.5 text-sm text-[#7A4E00]">{t("free", { n: format.number(yearFreeMonths) })}</span>}
          </p>
          <p className="mt-2 text-4xl font-bold text-[#0E3B2B] tabular-nums sm:text-5xl">
            {taka(shownYear)} <span className="text-lg font-medium text-[#56616D]">{t("perYear")}</span>
          </p>
          <p className="mt-1 text-[#56616D]">{t("yearlyNote")}</p>
        </div>
      </div>
      {/* every plan has the school website: show it on the demo school, and the software itself */}
      <div className="mt-5 rounded-2xl bg-[#EEF5F0] px-5 py-4">
        <p className="text-lg font-semibold text-[#0E3B2B]">{t("websiteNote")}</p>
        <div className="mt-3 flex flex-wrap gap-3">
        {demo && (
          <a href={demo} target="_blank" rel="noopener" id="price-demo-site" className="inline-flex min-h-11 w-full items-center justify-center gap-2 sm:w-auto rounded-xl bg-[#0E3B2B] px-4 text-center font-semibold text-white hover:bg-[#145C42]">
            {t("websiteSee")}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
          </a>
        )}
        <a href="#demo" className="inline-flex min-h-11 w-full items-center justify-center rounded-xl sm:w-auto border border-[#CFDDD5] bg-white px-4 text-center font-semibold text-[#0E3B2B] hover:bg-[#F6FAF8]">{t("softwareSee")}</a>
        </div>
      </div>
      <p className="mt-4 text-sm text-[#56616D]">{t("sms")}</p>
    </div>
  );
}
