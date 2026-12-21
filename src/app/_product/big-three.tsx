// The product website's "three big chores, gone": fees in cash or online, online admission, and the
// year-end promotion. Each row has the words on one side and, on the other, a small drawing of that
// screen made in code from the software's own words and colours (sharp on any screen, no demo
// banners, nothing to re-shoot when the screens change). The rows swap sides; on a phone the
// drawing comes under the words.
import { getTranslations } from "next-intl/server";
import { WaveTitle } from "./wave-title";

type Row = { title: string; text: string; points: string[]; note?: string };

const CARD = "rounded-2xl border border-[#DDE6E1] bg-white shadow-[0_24px_50px_-28px_rgba(14,59,43,0.45)]";

function Tick() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1F7A4D" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mt-1 shrink-0">
      <path d="m5 12 5 5 9-10" />
    </svg>
  );
}

function Done({ className = "" }: { className?: string }) {
  return (
    <span className={`grid size-6 shrink-0 place-items-center rounded-full bg-[#1F7A4D] text-white ${className}`} aria-hidden>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
    </span>
  );
}

type FeesUi = { student: string; class: string; due: string; amount: string; bkash: string; card: string; spg: string; cash: string; receipt: string; paid: string };
function FeesDrawing({ ui }: { ui: FeesUi }) {
  return (
    <div className="relative mx-auto max-w-md pb-10">
      <div className={`${CARD} p-5`}>
        <p className="text-lg font-bold text-[#0E3B2B]">{ui.student}</p>
        <p className="text-sm text-[#56616D]">{ui.class}</p>
        <div className="mt-4 flex items-baseline justify-between rounded-xl bg-[#F6FAF8] px-4 py-3">
          <span className="text-[#3D4A44]">{ui.due}</span>
          <span className="text-2xl font-bold text-[#0E3B2B]">{ui.amount}</span>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-sm font-semibold text-white">
          <span className="rounded-lg bg-[#E2136E] py-2.5 text-center">{ui.bkash}</span>
          <span className="rounded-lg bg-[#0E3B2B] py-2.5 text-center">{ui.card}</span>
          <span className="rounded-lg bg-[#0B6B3A] py-2.5 text-center">{ui.spg}</span>
        </div>
      </div>
      {/* the office's cash lands in the same book */}
      <div style={{ "--pl-float-s": "6s", "--pl-float-d": "-1s" } as React.CSSProperties} className={`${CARD} pl-float absolute -bottom-1 right-2 flex items-center gap-3 px-4 py-3 sm:-right-4`}>
        <Done />
        <span className="text-sm leading-snug">
          <b className="text-[#0E3B2B]">{ui.cash}</b>
          <br />
          <span className="text-[#56616D]">{ui.receipt}</span>
        </span>
      </div>
    </div>
  );
}

type AdmissionUi = { head: string; class: string; fields: string[]; values: string[]; fee: string; pay: string; sms: string };
function AdmissionDrawing({ ui }: { ui: AdmissionUi }) {
  return (
    <div className="relative mx-auto flex max-w-lg justify-center pb-6 pt-2 sm:justify-end sm:pr-6">
      {/* a phone with the application form (from sm up at the right, the SMS and the barcode beside it) */}
      <div className="w-64 rounded-[28px] bg-[#121A17] p-2 shadow-2xl">
        <div className="rounded-[22px] bg-white px-4 pb-5 pt-6">
          <p className="text-lg font-bold text-[#0E3B2B]">{ui.head}</p>
          <p className="text-sm text-[#56616D]">{ui.class}</p>
          <div className="mt-3 space-y-2.5">
            {ui.fields.map((f, i) => (
              <div key={f}>
                <p className="text-xs text-[#56616D]">{f}</p>
                <p className="mt-0.5 rounded-lg border border-[#CFDDD5] px-3 py-1.5 text-sm text-[#1B2420]">{ui.values[i]}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm font-semibold text-[#0E3B2B]">{ui.fee}</p>
          <p className="mt-2 rounded-lg bg-[#E2136E] py-2.5 text-center text-sm font-semibold text-white">{ui.pay}</p>
        </div>
      </div>
      {/* the SMS that follows */}
      <div style={{ "--pl-float-s": "5.5s", "--pl-float-d": "-2.5s" } as React.CSSProperties} className={`${CARD} pl-float absolute left-0 top-16 hidden max-w-52 items-start gap-2.5 px-3.5 py-3 sm:flex`}>
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#FBF1DC] text-[#8A5A00]" aria-hidden>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v11H8l-4 4z" /></svg>
        </span>
        <span className="text-[13px] leading-snug text-[#2C3833]">{ui.sms}</span>
      </div>
      {/* the form's barcode */}
      <div style={{ "--pl-float-s": "7s", "--pl-float-d": "-4s" } as React.CSSProperties} className={`${CARD} pl-float absolute bottom-16 left-8 hidden px-3 py-2.5 sm:block`} aria-hidden>
        <svg width="112" height="34" viewBox="0 0 112 34">
          {[2, 5, 7, 11, 13, 14, 18, 21, 25, 26, 29, 33, 35, 38, 41, 42, 46, 49, 53, 54, 57, 61, 63, 66, 69, 70, 74, 77, 81, 82, 85, 89, 91, 94, 97, 98, 102, 105, 108].map((x, i) => (
            <rect key={x} x={x} width={i % 3 === 0 ? 2 : 1} height="34" fill="#1B2420" />
          ))}
        </svg>
      </div>
    </div>
  );
}

type PromotionUi = { head: string; cols: string[]; rows: string[][]; button: string };
// on the smallest phones without the GPA column: the red "same class" already says who failed
function PromotionDrawing({ ui }: { ui: PromotionUi }) {
  return (
    <div className={`${CARD} mx-auto max-w-lg overflow-hidden`}>
      <p className="border-b border-[#E3ECE7] bg-[#F6FAF8] px-4 py-3.5 font-bold sm:px-5 text-[#0E3B2B]">{ui.head}</p>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs text-[#56616D]">
            {ui.cols.map((c, i) => (
              <th key={c} scope="col" className={`whitespace-nowrap px-2 py-2.5 font-medium first:pl-4 last:pr-4 sm:px-3 sm:first:pl-5 sm:last:pr-5 ${i === 3 ? "text-right" : ""} ${i === 1 ? "hidden sm:table-cell" : ""}`}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ui.rows.map(([name, gpa, where, roll]) => {
            const stays = gpa === "F";
            return (
              <tr key={name} className="border-t border-[#EEF2F0]">
                <td className="whitespace-nowrap py-2.5 pl-4 pr-2 font-medium text-[#1B2420] sm:pl-5 sm:pr-3">{name}</td>
                <td className={`hidden px-2 py-2.5 tabular-nums sm:table-cell sm:px-3 ${stays ? "font-semibold text-[#B42318]" : "text-[#2C3833]"}`}>{gpa}</td>
                <td className="px-2 py-2.5 sm:px-3">
                  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs sm:px-2.5 font-semibold ${stays ? "bg-[#FDECEA] text-[#9A2A1E]" : "bg-[#E6F3EC] text-[#1F7A4D]"}`}>{where}</span>
                </td>
                <td className="py-2.5 pl-2 pr-4 text-right sm:pl-3 sm:pr-5 font-semibold tabular-nums text-[#0E3B2B]">{roll}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="border-t border-[#E3ECE7] px-4 py-4 sm:px-5">
        <span className="inline-flex items-center gap-2 rounded-lg bg-[#0E3B2B] px-4 py-2.5 text-sm font-semibold text-white">
          {ui.button}
        </span>
      </div>
    </div>
  );
}

export async function BigThree() {
  const t = await getTranslations("productSite.three");
  const rows: { key: "fees" | "admission" | "promotion"; drawing: React.ReactNode }[] = [
    { key: "fees", drawing: <FeesDrawing ui={t.raw("fees.ui") as FeesUi} /> },
    { key: "admission", drawing: <AdmissionDrawing ui={t.raw("admission.ui") as AdmissionUi} /> },
    { key: "promotion", drawing: <PromotionDrawing ui={t.raw("promotion.ui") as PromotionUi} /> },
  ];
  return (
    <section id="three" data-dot="three" className="scroll-mt-4 bg-[#F6FAF8]">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <h2 className="text-3xl font-bold leading-tight text-[#0E3B2B] sm:text-4xl"><WaveTitle text={t("title")} /></h2>
        <p className="mt-3 max-w-3xl text-lg leading-relaxed text-[#3D4A44]">{t("text")}</p>
        <div className="mt-12 space-y-16 lg:space-y-20">
          {rows.map(({ key, drawing }, i) => {
            const row = t.raw(key) as Row;
            return (
              <div key={key} className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
                <div className={`min-w-0 ${i % 2 ? "lg:order-last" : ""}`}>
                  <h3 className="text-2xl font-bold leading-snug text-[#0E3B2B] sm:text-[1.75rem]">{row.title}</h3>
                  <p className="mt-3 text-lg leading-relaxed text-[#3D4A44]">{row.text}</p>
                  <ul className="mt-4 space-y-2 text-lg text-[#2C3833]">
                    {row.points.map((p) => (
                      <li key={p} className="flex gap-2.5"><Tick />{p}</li>
                    ))}
                  </ul>
                  {row.note && <p className="mt-4 rounded-xl border border-[#E8D9B5] bg-[#FBF6EA] px-4 py-3 text-[15px] leading-relaxed text-[#5C4A1E]">{row.note}</p>}
                </div>
                {/* a drawing of the screen, not a real one: hidden from screen readers, the words above say it */}
                <div aria-hidden className="min-w-0">{drawing}</div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
