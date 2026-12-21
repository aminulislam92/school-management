// The product website's "a school day, on ShikkhaDesk": the smaller everyday features told as one
// day, in the order a school lives it — the machine at the gate, the routine, class plans,
// homework, the library, leave, and marks to results after the exams. A time rail runs down the
// left and fills as the visitor scrolls (day-rail.tsx); each stop has a card with a few words and
// a small drawing of what that screen shows (made in code: hidden from screen readers, the words
// say it).
import { getTranslations } from "next-intl/server";
import { DayRail } from "./day-rail";
import { WaveTitle } from "./wave-title";

type Item = { time: string; title: string; text: string; ui: { head: string; rows: string[]; badge?: string } };

function Chip({ ui }: { ui: Item["ui"] }) {
  return (
    <div aria-hidden className="rounded-xl border border-[#E3ECE7] bg-[#F6FAF8] px-3.5 py-3 text-sm md:w-60 md:shrink-0">
      <p className="font-semibold text-[#0E3B2B]">{ui.head}</p>
      {ui.rows.map((r) => (
        <p key={r} className="mt-0.5 text-[#3D4A44]">{r}</p>
      ))}
      {ui.badge && (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#E6F3EC] px-2.5 py-0.5 text-xs font-semibold text-[#1F7A4D]">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
          {ui.badge}
        </p>
      )}
    </div>
  );
}

export async function SchoolDay() {
  const t = await getTranslations("productSite.day");
  const items = t.raw("items") as Item[];
  return (
    <section id="day" data-dot="day" className="mx-auto max-w-6xl scroll-mt-4 px-4 py-20 sm:px-6">
      <h2 className="text-3xl font-bold leading-tight text-[#0E3B2B] sm:text-4xl"><WaveTitle text={t("title")} /></h2>
      <p className="mt-3 max-w-3xl text-lg leading-relaxed text-[#3D4A44]">{t("text")}</p>
      {/* the time column, then the rail (a dot per stop), then the card; on a phone the time goes
          into the card, so the card has the width */}
      <div className="relative mt-10">
        <DayRail />
        <ol className="space-y-5">
        {items.map((it) => (
          <li key={it.title} className="grid grid-cols-[1.5rem_minmax(0,1fr)] items-start sm:grid-cols-[7rem_2.5rem_minmax(0,1fr)]">
            <p className="hidden pr-3 pt-5 text-right font-bold leading-snug text-[#8F5D00] sm:block">{it.time}</p>
            <span className="relative z-10 mx-auto mt-[1.15rem] block size-3.5 rounded-full border-[3px] border-[#1F7A4D] bg-white sm:mt-6" aria-hidden />
            <div className="rounded-2xl border border-[#DDE6E1] bg-white p-4 sm:p-5 md:flex md:items-center md:justify-between md:gap-6">
              <div className="max-w-xl">
                <p className="mb-0.5 text-sm font-bold text-[#8F5D00] sm:hidden">{it.time}</p>
                <h3 className="text-xl font-bold text-[#0E3B2B]">{it.title}</h3>
                <p className="mt-1.5 leading-relaxed text-[#3D4A44]">{it.text}</p>
              </div>
              <div className="mt-4 md:mt-0">
                <Chip ui={it.ui} />
              </div>
            </div>
          </li>
        ))}
        </ol>
      </div>
    </section>
  );
}
