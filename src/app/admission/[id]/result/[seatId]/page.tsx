// /admission/3/result/7 on a school's site (T6.11): one class's published admission result —
// the merit list and the waiting list (application number and name only), what the chosen must
// do, and for a lottery the draw's code. Not found until the school publishes it.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { publicResult } from "@/server/admission/selection";
import { SiteFrame } from "../../../../_site/site-frame";

type Params = Promise<{ id: string; seatId: string }>;

export default function ResultPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={null}>
      <Result params={params} />
    </Suspense>
  );
}

async function Result({ params }: { params: Params }) {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const p = await params;
  const circularId = Number(p.id);
  const seatId = Number(p.seatId);
  if (!Number.isInteger(circularId) || circularId <= 0 || !Number.isInteger(seatId) || seatId <= 0) notFound();
  const r = await publicResult(forSchool(school.id), circularId, seatId);
  if (!r) notFound();
  const t = await getTranslations("admissionResult");
  const ta = await getTranslations("apply");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const cls = name(r.seat.class);

  const list = (id: string, rows: typeof r.chosen, waiting = false) => (
    <table className="mt-3 w-full border-collapse text-left" id={id}>
      <thead>
        <tr className="border-b-2 border-[var(--site-main)] text-sm text-[#56616D]">
          <th className="w-16 py-2 pr-4 text-right font-medium">{t("no")}</th>
          <th className="py-2 pr-4 font-medium">{t("appNo")}</th>
          <th className="py-2 font-medium">{t("name")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((x, i) => (
          <tr key={x.appNo} className="border-b border-[#E2E6EA]" data-app={x.appNo}>
            <td className="py-2 pr-4 text-right tabular-nums">{format.number(waiting ? i + 1 : (x.meritPos ?? i + 1))}</td>
            <td className="py-2 pr-4 font-mono">{x.appNo}</td>
            <td className="py-2">{name(x)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <SiteFrame schoolId={school.id} id="admission-result">
      <Link href={`/admission/${r.seat.circular.id}`} className="inline-flex items-center gap-1 text-sm text-[#56616D] hover:text-[#17212B] print:hidden"><ArrowLeft className="size-4" />{r.seat.circular.title}</Link>
      <p className="mt-6 text-sm text-[#56616D]">{ta("sessionN", { name: r.seat.circular.session.name })} · {ta(`selections.${r.seat.selection}`)}</p>
      <h1 className="mt-1 text-3xl font-bold leading-snug">{t("title", { cls })}</h1>
      <p className="mt-2 text-sm text-[#56616D]">{t("publishedOn", { when: format.dateTime(r.seat.resultAt!, { dateStyle: "long", timeZone: "Asia/Dhaka" }) })}</p>

      {r.seat.resultNote && <div className="mt-6 max-w-[68ch] whitespace-pre-line border-l-4 border-[var(--site-main)] bg-[var(--site-tint)] p-4 leading-7" id="result-note">{r.seat.resultNote}</div>}

      <section aria-labelledby="chosen-title" className="mt-8">
        <h2 id="chosen-title" className="text-xl font-bold">{t("chosenTitle", { n: r.chosen.length })}</h2>
        {r.chosen.length ? list("chosen-list", r.chosen) : <p className="mt-3 text-[#56616D]">{t("none")}</p>}
      </section>

      {r.waiting.length > 0 && (
        <section aria-labelledby="waiting-title" className="mt-10">
          <h2 id="waiting-title" className="text-xl font-bold">{t("waitingTitle", { n: r.waiting.length })}</h2>
          <p className="mt-1 text-sm text-[#56616D]">{t("waitingHint")}</p>
          {list("waiting-list", r.waiting, true)}
        </section>
      )}

      {r.seat.lotterySeed && (
        <p className="mt-8 text-sm text-[#56616D]" id="lottery-code">{t("lotteryCode", { code: r.seat.lotterySeed })}</p>
      )}
      <p className="mt-6 text-sm text-[#56616D]">
        {t("findYours")} <Link href="/admission#find-title" className="font-medium text-[var(--site-main)] underline underline-offset-4">{ta("findTitle")}</Link>
      </p>
      <div className="mt-6 print:hidden"><PrintButton label={ta("print")} /></div>
    </SiteFrame>
  );
}
