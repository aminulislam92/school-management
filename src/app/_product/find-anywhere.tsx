// The product website's "no more digging through registers": a dark green band. On one side what
// it means (from anywhere, day or night; the search; each person sees what their work needs; a
// backup every night) and a short before / now; on the other a drawing of the panel's search box
// (Ctrl+K) searching round and round by a name, a mobile number and a receipt number, with what each
// finds (type-loop.tsx). The drawing is hidden from screen readers: the words say it.
import { getTranslations } from "next-intl/server";
import { SearchLoop, type Search } from "./type-loop";
import { WaveTitle } from "./wave-title";


export async function FindAnywhere() {
  const t = await getTranslations("productSite.find");
  const points = t.raw("points") as string[];
  const compare = t.raw("compare") as [string, string][];
  const ui = t.raw("ui") as { searches: Search[] };
  const tl = await getTranslations("productSite.loop");
  return (
    <section id="find" data-dot="find" className="scroll-mt-4 bg-[#0E3B2B] text-white">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
        <div className="min-w-0">
          <h2 className="text-3xl font-bold leading-tight sm:text-4xl"><WaveTitle text={t("title")} /></h2>
          <p className="mt-3 text-lg leading-relaxed text-[#CFE3D7]">{t("text")}</p>
          <ul className="mt-6 space-y-3 text-lg">
            {points.map((p) => (
              <li key={p} className="flex gap-2.5">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#E8B04A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mt-1 shrink-0"><path d="m5 12 5 5 9-10" /></svg>
                {p}
              </li>
            ))}
          </ul>
          <dl className="mt-8 grid grid-cols-2 overflow-hidden rounded-2xl border border-white/20 text-[15px]">
            <dt className="border-b border-r border-white/20 px-4 py-2 text-sm font-semibold text-[#CFE3D7]">{t("before")}</dt>
            <dt className="border-b border-white/20 px-4 py-2 text-sm font-semibold text-[#E8B04A]">{t("now")}</dt>
            {compare.map(([was, now], k) => (
              <div key={was} className="contents">
                <dd className={`border-r border-white/20 px-4 py-3 text-[#CFE3D7] ${k < compare.length - 1 ? "border-b" : ""}`}>{was}</dd>
                <dd className={`border-white/20 px-4 py-3 font-semibold ${k < compare.length - 1 ? "border-b" : ""}`}>{now}</dd>
              </div>
            ))}
          </dl>
        </div>
        {/* the panel's search box, drawn, searching round and round (type-loop.tsx) */}
        <div className="min-w-0">
          <SearchLoop searches={ui.searches} labels={{ pause: tl("pause"), play: tl("play") }} />
        </div>
      </div>
    </section>
  );
}
