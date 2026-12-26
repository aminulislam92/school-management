// /holidays on a school's site (T27.4) — the year's holidays the school put on its website (the
// holiday list in the academic setup, "show on the website"), the ones still to come first. A
// part-day holiday shows when school closes. ?year= another year (this one and the next as tabs).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { CalendarOff, Clock } from "lucide-react";
import { toDhakaYmd } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { siteMetadata } from "@/server/school/seo";
import { siteHolidays } from "@/server/school/site-holidays";
import type { HolidayRange } from "@/server/services/school-days";
import { holidayWords } from "../_site/holiday-words";
import { SectionHeading } from "../_site/alpona";
import { SiteFrame } from "../_site/site-frame";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.nav");
  return siteMetadata({ title: t("holidays"), about: "holidays", path: "/holidays" });
}

export default function PublicHolidaysPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  return (
    <Suspense fallback={null}>
      <Holidays searchParams={searchParams} />
    </Suspense>
  );
}

async function Holidays({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const school = await getCurrentSchool();
  if (!school) notFound();
  await connection(); // "still to come" needs today
  const now = new Date();
  const thisYear = Number(toDhakaYmd(now).slice(0, 4));
  const asked = Number((await searchParams).year);
  const year = asked === thisYear + 1 || asked === thisYear - 1 ? asked : thisYear;
  const { coming, past } = await siteHolidays(school.id, year, now);
  const t = await getTranslations("site.holidays");
  const w = await holidayWords();

  const row = (r: HolidayRange, done: boolean) => {
    const time = w.time(r);
    return (
      <li key={`${r.from}-${r.title}`} data-holiday={r.from} className={`flex flex-col gap-1 border-b border-[#E3E7EB] py-3 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-6 ${done ? "text-[#56616D]" : ""}`}>
        <span className="shrink-0 font-semibold tabular-nums sm:w-64">{w.dates(r)}</span>
        <span className="min-w-0 flex-1 text-[1.05rem] font-medium">{r.title}</span>
        <span className="flex shrink-0 items-center gap-1.5 text-sm">
          {time ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-900"><Clock className="size-3.5" aria-hidden />{t("closesAt", { time })}</span>
          ) : (
            t("days", { n: r.days })
          )}
        </span>
      </li>
    );
  };
  const tab = "rounded-full border px-3 py-1 text-sm";

  return (
    <SiteFrame schoolId={school.id} id="holidays" active="holidays">
      <SectionHeading as="h1">{t("heading", { year: w.year(year) })}</SectionHeading>
      <nav aria-label={t("years")} className="mt-5 flex flex-wrap gap-2" id="holiday-years">
        {[thisYear - 1, thisYear, thisYear + 1].map((y) => (
          <Link key={y} href={y === thisYear ? "/holidays" : `/holidays?year=${y}`} aria-current={y === year ? "page" : undefined}
            className={`${tab} ${y === year ? "border-[var(--site-main)] bg-[var(--site-main)] text-white" : "border-[#D5DBE1] hover:bg-[var(--site-tint)]"}`}>
            {w.year(y)}
          </Link>
        ))}
      </nav>
      {coming.length === 0 && past.length === 0 ? (
        <p className="mt-8 flex items-center gap-2 text-[#56616D]" id="holidays-none"><CalendarOff className="size-5" aria-hidden />{t("none")}</p>
      ) : (
        <div className="mt-8 space-y-10">
          {coming.length > 0 && (
            <section aria-labelledby="holidays-coming">
              <h2 id="holidays-coming" className="mb-2 text-lg font-bold">{t("coming")}</h2>
              <ul>{coming.map((r) => row(r, false))}</ul>
            </section>
          )}
          {past.length > 0 && (
            <section aria-labelledby="holidays-past">
              <h2 id="holidays-past" className="mb-2 text-lg font-bold text-[#56616D]">{t("past")}</h2>
              <ul>{past.map((r) => row(r, true))}</ul>
            </section>
          )}
        </div>
      )}
    </SiteFrame>
  );
}
