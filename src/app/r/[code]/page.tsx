// /r/<code> on a school's site — the public check of a receipt (the QR printed on it opens this).
// No login: the signed code is the proof. Shows only that the receipt is real (or void), its
// number, date, amount and method, and whose it is (name, class) — nothing private.
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { BadgeCheck, CircleX } from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { verifyReceipt } from "@/server/fees/receipt-verify";
import { getWebsite } from "@/server/school/website";
import { SiteFooter, SiteHeader, themeStyle } from "../../_site/site-chrome";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function ReceiptCheckPage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <Suspense fallback={null}>
      <Check params={params} />
    </Suspense>
  );
}

async function Check({ params }: { params: Promise<{ code: string }> }) {
  const current = await getCurrentSchool();
  if (!current) notFound();
  const { code } = await params;
  await connection();
  const sdb = forSchool(current.id);
  const [r, site, school] = await Promise.all([
    verifyReceipt(sdb, current.id, decodeURIComponent(code)),
    getWebsite(sdb),
    db.school.findUniqueOrThrow({ where: { id: current.id }, select: { nameBn: true, nameEn: true, logoUrl: true, eiin: true, phone: true, email: true, district: true, upazila: true, addressLine: true } }),
  ]);
  const t = await getTranslations("receiptCheck");
  const tr = await getTranslations("receipt");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const valid = r?.status === "VALID";

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#17212B]" style={themeStyle(site?.theme)}>
      <SiteHeader school={school} schoolId={current.id} />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10" id="receipt-check">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        {!r ? (
          <div className="mt-6 flex gap-3 border-l-4 border-red-600 bg-red-50 p-4" id="receipt-check-unknown">
            <CircleX className="mt-0.5 size-6 shrink-0 text-red-600" aria-hidden />
            <div>
              <p className="font-semibold text-red-800">{t("unknownTitle")}</p>
              <p className="mt-1 text-sm text-red-900/80">{t("unknown")}</p>
            </div>
          </div>
        ) : (
          <>
            <div className={`mt-6 flex gap-3 border-l-4 p-4 ${valid ? "border-green-700 bg-green-50" : "border-red-600 bg-red-50"}`} id={valid ? "receipt-check-valid" : "receipt-check-void"}>
              {valid ? <BadgeCheck className="mt-0.5 size-6 shrink-0 text-green-700" aria-hidden /> : <CircleX className="mt-0.5 size-6 shrink-0 text-red-600" aria-hidden />}
              <div>
                <p className={`font-semibold ${valid ? "text-green-900" : "text-red-800"}`}>{valid ? t("validTitle") : t("voidTitle")}</p>
                <p className={`mt-1 text-sm ${valid ? "text-green-900/80" : "text-red-900/80"}`}>
                  {valid ? t("valid") : t("void", { date: format.dateTime(r.voidedAt ?? r.paidAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" }) })}
                </p>
              </div>
            </div>
            <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-[0.95rem]">
              <dt className="text-[#56616D]">{tr("receiptNo")}</dt><dd className="font-semibold tabular-nums">{r.receiptNo}</dd>
              <dt className="text-[#56616D]">{tr("amount")}</dt><dd className={`font-semibold ${valid ? "" : "line-through"}`}>৳{format.number(Number(r.amount), { maximumFractionDigits: 2 })}</dd>
              <dt className="text-[#56616D]">{tr("date")}</dt><dd>{format.dateTime(r.paidAt, { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Dhaka" })}</dd>
              <dt className="text-[#56616D]">{tr("method")}</dt><dd>{tr(`methods.${r.method}`)}</dd>
              <dt className="text-[#56616D]">{tr("student")}</dt><dd>{bn ? r.student.nameBn : r.student.nameEn}</dd>
              <dt className="text-[#56616D]">{t("class")}</dt>
              <dd>{tr("classLine", { class: bn ? r.student.class.nameBn : r.student.class.nameEn, section: r.student.section, roll: r.student.roll })} · {r.student.session}</dd>
            </dl>
            <p className="mt-8 text-sm text-[#56616D]">{t("note")}</p>
          </>
        )}
      </main>
      <SiteFooter school={school} schoolId={current.id} />
    </div>
  );
}
