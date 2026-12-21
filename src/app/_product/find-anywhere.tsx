// The product website's "no more digging through registers": a dark green band. On one side what
// it means (from anywhere, day or night; the search; each person sees what their work needs; a
// backup every night) and a short before / now; on the other a drawing of the panel's search box
// (Ctrl+K) typing a name, with the student, teacher and guardian it finds. The drawing is hidden
// from screen readers: the words say it.
import { getTranslations } from "next-intl/server";
import { TypeOnce } from "./type-once";

type Result = { kind: string; name: string; meta: string };

export async function FindAnywhere() {
  const t = await getTranslations("productSite.find");
  const points = t.raw("points") as string[];
  const compare = t.raw("compare") as [string, string][];
  const ui = t.raw("ui") as { query: string; results: Result[] };
  return (
    <section id="find" data-dot="features" className="scroll-mt-4 bg-[#0E3B2B] text-white">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
        <div className="min-w-0">
          <h2 className="text-3xl font-bold leading-tight sm:text-4xl">{t("title")}</h2>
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
        {/* the panel's search box, drawn */}
        <div aria-hidden className="min-w-0">
          <div className="mx-auto max-w-md rounded-2xl bg-white p-3 text-[#1B2420] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.5)]">
            <div className="flex items-center gap-2.5 rounded-xl border-2 border-[#0E3B2B] px-3.5 py-3">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#56616D" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
              <span className="flex-1 text-lg font-semibold"><TypeOnce text={ui.query} /></span>
              <kbd className="rounded-md border border-[#DDE6E1] bg-[#F6FAF8] px-2 py-0.5 font-sans text-xs text-[#56616D]">Ctrl K</kbd>
            </div>
            <ul className="mt-2">
              {ui.results.map((r) => (
                <li key={r.name} className="flex items-center gap-3 rounded-xl px-3 py-2.5 first:bg-[#EEF5F0]">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#CFE3D7] font-bold text-[#0E3B2B]">{r.name.slice(0, 1)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-[#0E3B2B]">{r.name}</span>
                    <span className="block truncate text-sm text-[#56616D]">{r.meta}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-[#FBF1DC] px-2.5 py-0.5 text-xs font-semibold text-[#7A4E00]">{r.kind}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
