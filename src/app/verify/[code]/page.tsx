// /verify/<code> on a school's site — the public check of a certificate (T13.2): the QR printed on
// a TC, testimonial or other certificate opens it, so another school, a board office, an
// employer or a bank can see it is real and not cancelled — no login. The signed code is the
// proof (src/server/certificates/register.ts). Only the bare facts show: the kind, number, name
// and date, and whether it was cancelled (never the reason, nor anything else it says).
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { BadgeCheck, CircleX } from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentSchool } from "@/lib/tenant";
import { verifyCertificate } from "@/server/certificates/register";
import { forSchool } from "@/server/db/school-db";
import { getWebsite } from "@/server/school/website";
import { SiteFooter, SiteHeader, themeStyle } from "../../_site/site-chrome";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function CertificateCheckPage({ params }: { params: Promise<{ code: string }> }) {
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
  const [c, site, school] = await Promise.all([
    verifyCertificate(sdb, current.id, decodeURIComponent(code)),
    getWebsite(sdb),
    db.school.findUniqueOrThrow({ where: { id: current.id }, select: { nameBn: true, nameEn: true, logoUrl: true, eiin: true, phone: true, email: true, district: true, upazila: true, addressLine: true } }),
  ]);
  const t = await getTranslations("certificateCheck");
  const tk = await getTranslations("certificates.kinds");
  const format = await getFormatter();
  const valid = c?.status === "ISSUED";
  const day = (d: Date) => format.dateTime(d, { dateStyle: "long", timeZone: "Asia/Dhaka" });

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#17212B]" style={themeStyle(site?.theme)}>
      <SiteHeader school={school} schoolId={current.id} />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10" id="certificate-check">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        {!c ? (
          <div className="mt-6 flex gap-3 border-l-4 border-red-600 bg-red-50 p-4" id="certificate-check-unknown">
            <CircleX className="mt-0.5 size-6 shrink-0 text-red-600" aria-hidden />
            <div>
              <p className="font-semibold text-red-800">{t("unknownTitle")}</p>
              <p className="mt-1 text-sm text-red-900/80">{t("unknown")}</p>
            </div>
          </div>
        ) : (
          <>
            <div className={`mt-6 flex gap-3 border-l-4 p-4 ${valid ? "border-green-700 bg-green-50" : "border-red-600 bg-red-50"}`} id={valid ? "certificate-check-valid" : "certificate-check-cancelled"}>
              {valid ? <BadgeCheck className="mt-0.5 size-6 shrink-0 text-green-700" aria-hidden /> : <CircleX className="mt-0.5 size-6 shrink-0 text-red-600" aria-hidden />}
              <div>
                <p className={`font-semibold ${valid ? "text-green-900" : "text-red-800"}`}>{valid ? t("validTitle") : t("cancelledTitle")}</p>
                <p className={`mt-1 text-sm ${valid ? "text-green-900/80" : "text-red-900/80"}`}>
                  {valid ? t("valid") : t("cancelled", { date: day(c.cancelledAt ?? c.issuedAt) })}
                </p>
              </div>
            </div>
            <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-[0.95rem]">
              <dt className="text-[#56616D]">{t("kind")}</dt><dd className="font-semibold">{tk(c.kind)}</dd>
              <dt className="text-[#56616D]">{t("number")}</dt><dd className={`font-semibold tabular-nums ${valid ? "" : "line-through"}`}>{c.number}</dd>
              <dt className="text-[#56616D]">{t("name")}</dt><dd>{c.name}</dd>
              <dt className="text-[#56616D]">{t("issued")}</dt><dd>{day(c.issuedAt)}</dd>
            </dl>
            <p className="mt-8 text-sm text-[#56616D]">{t("note")}</p>
          </>
        )}
      </main>
      <SiteFooter school={school} schoolId={current.id} />
    </div>
  );
}
