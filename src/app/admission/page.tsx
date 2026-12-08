// /admission on a school's site (T6.9): the admission circulars that are open or coming (and
// those closed lately), and "find my application" for parents who already applied.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { overallPhase, seatPhase } from "@/server/admission/admission-schema";
import { admissionOnline } from "@/server/admission/applications";
import { publicCirculars } from "@/server/admission/circulars";
import { SiteFrame } from "../_site/site-frame";
import { FindForm } from "./_components/find-form";
import { PhaseTag } from "./_components/phase-tag";
import type { Metadata } from "next";
import { siteMetadata } from "@/server/school/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.nav");
  return siteMetadata({ title: t("admission"), about: "admission", path: "/admission" });
}

export default function AdmissionPage() {
  return (
    <Suspense fallback={null}>
      <Admission />
    </Suspense>
  );
}

async function Admission() {
  const school = await getCurrentSchool();
  if (!school) notFound();
  await connection();
  const now = new Date();
  const t = await getTranslations("apply");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const online = await admissionOnline(school.id, now);
  const circulars = online ? await publicCirculars(forSchool(school.id), now) : [];
  const day = (d: Date) => format.dateTime(d, { dateStyle: "long", timeZone: "Asia/Dhaka" });

  return (
    <SiteFrame schoolId={school.id} active="admission" id="admission-list">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-[#56616D] hover:text-[#17212B]"><ArrowLeft className="size-4" />{t("backHome")}</Link>
      <h1 className="mt-6 text-3xl font-bold">{t("title")}</h1>

      {circulars.length === 0 ? (
        <p className="mt-6 border-l-4 border-[var(--site-main)] bg-[var(--site-tint)] p-4" id="no-circulars">{t("none")}</p>
      ) : (
        <ul className="mt-6 space-y-4">
          {circulars.map((c) => {
            const phase = overallPhase(c, c.seats, now);
            return (
              <li key={c.id} className="border border-[#D5DBE0] p-5" data-circular={c.id}>
                <div className="flex flex-wrap items-center gap-2"><PhaseTag phase={phase} /><span className="text-sm text-[#56616D]">{t("sessionN", { name: c.session.name })}</span></div>
                <h2 className="mt-2 text-xl font-bold leading-snug">
                  <Link href={`/admission/${c.id}`} className="hover:underline">{c.title}</Link>
                </h2>
                <p className="mt-1 text-sm text-[#2E3A46]">{t("window", { from: day(c.applyFrom), to: day(c.applyTo) })}</p>
                <ul className="mt-3 flex flex-wrap gap-2" aria-label={t("classesTitle")}>
                  {c.seats.map((s) => {
                    const p = seatPhase(c, s, now);
                    return (
                      <li key={s.id} className={`border px-2.5 py-1 text-sm ${p === "open" ? "border-[var(--site-main)] text-[#17212B]" : "border-[#D5DBE0] text-[#8A949E]"}`} data-class-phase={p}>
                        <span className="font-semibold">{bn ? s.class.nameBn : s.class.nameEn}</span> <span>· {p === "open" ? t("seatsN", { n: s.seats }) : t(`phases.${p}`)}</span>
                      </li>
                    );
                  })}
                </ul>
                <Link href={`/admission/${c.id}`} className="mt-4 inline-flex h-10 items-center gap-1.5 bg-[var(--site-main)] px-4 font-medium text-white hover:bg-[var(--site-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)]">
                  {phase === "open" ? t("applyNow") : t("details")}<ArrowRight className="size-4" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <section aria-labelledby="find-title" className="mt-12 border-t border-[#E2E6EA] pt-8">
        <h2 id="find-title" className="text-xl font-bold">{t("findTitle")}</h2>
        <p className="mt-1 text-sm text-[#56616D]">{t("findHint")}</p>
        <FindForm />
      </section>
    </SiteFrame>
  );
}
