"use client";

// The product website's price calculator: a slider for the number of students, and what the
// school pays a month and a year (the super admin's price per student and yearly free months).
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { planPrice, STUDENTS_MAX, STUDENTS_MIN } from "@/server/product/product-site-schema";

export function PriceCalculator({ pricePerStudent, yearFreeMonths }: { pricePerStudent: number; yearFreeMonths: number }) {
  const t = useTranslations("productSite.pricing");
  const format = useFormatter();
  const [n, setN] = useState(500);
  const { month, year } = planPrice(n, { pricePerStudent, yearFreeMonths });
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
          <p className="mt-2 text-4xl font-bold text-[#0E3B2B] sm:text-5xl">
            {taka(month)} <span className="text-lg font-medium text-[#56616D]">{t("perMonth")}</span>
          </p>
          <p className="mt-1 text-[#56616D]">{t("monthlyNote")}</p>
        </div>
        <div className="rounded-2xl border-2 border-[#D9951A] p-5" id="price-year">
          <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {t("yearly")}
            {yearFreeMonths > 0 && <span className="rounded-full bg-[#FBF1DC] px-2.5 py-0.5 text-sm text-[#7A4E00]">{t("free", { n: format.number(yearFreeMonths) })}</span>}
          </p>
          <p className="mt-2 text-4xl font-bold text-[#0E3B2B] sm:text-5xl">
            {taka(year)} <span className="text-lg font-medium text-[#56616D]">{t("perYear")}</span>
          </p>
          <p className="mt-1 text-[#56616D]">{t("yearlyNote")}</p>
        </div>
      </div>
      <p className="mt-4 text-sm text-[#56616D]">{t("sms")}</p>
    </div>
  );
}
