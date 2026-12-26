// T27.3: on the school's home page, under the slider — a holiday today or in the next few days (only
// those on the website): "আগামীকাল (১৬ ডিসেম্বর, বুধবার) বিজয় দিবস: স্কুল বন্ধ", "আজ শিক্ষক সভা: দুপুর
// ১২:০০-এ ছুটি", with a link to the list.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight, CalendarOff } from "lucide-react";
import type { HolidayBanner } from "@/server/school/site-holidays-rules";
import { holidayWords } from "./holiday-words";

export async function HolidayBar({ banner }: { banner: HolidayBanner }) {
  const t = await getTranslations("site.holidays");
  const w = await holidayWords();
  const r = banner.range;
  const time = w.time(r);
  // what happens: closes early, or closed (until the last day, when it runs on past today)
  const closed = time ? t("bar.closesAt", { time }) : banner.when === "today" && r.to > r.from ? t("bar.closedUntil", { date: w.day(r.to, false) }) : t("bar.closed");
  const date = banner.when === "tomorrow" ? w.day(r.from) : w.dates(r);
  return (
    <section aria-label={t("bar.label")} className="mx-auto mt-8 w-full site-wide px-4" id="site-holiday">
      <div className="flex flex-col gap-3 border-l-4 border-amber-500 bg-amber-50 p-4 sm:flex-row sm:items-center sm:gap-5">
        <CalendarOff className="hidden size-7 shrink-0 text-amber-700 sm:block" aria-hidden />
        <p className="min-w-0 flex-1 text-lg font-semibold leading-snug text-[#3D2E06]">
          {t(`bar.${banner.when}`, { title: r.title, date, closed })}
        </p>
        <Link href="/holidays" className="inline-flex w-fit shrink-0 items-center gap-1 text-sm font-semibold text-amber-900 underline-offset-4 hover:underline">
          {t("see")}
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </section>
  );
}
