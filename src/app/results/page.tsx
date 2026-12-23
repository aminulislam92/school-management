// /results on a school's website — the public result search (src/server/results/public-results.ts):
// pick the result (an exam's or the final), the section, the roll and — when the school asks for it —
// the date of birth, and answer a small sum. Only while the school has turned the search on
// (website settings); only published results that the office left on the website.
// ?r=24 picks that result (the home page's "result published" strip links here).
// Not for search engines (noindex); no referrer, so the page's address never leaks a roll.
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { siteMetadata } from "@/server/school/seo";
import { publicResultChoices, publicResultsSettings } from "@/server/results/public-results";
import { newCaptcha } from "@/server/results/public-results-rules";
import { SiteFrame } from "../_site/site-frame";
import { ResultSearch } from "./result-search";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.results");
  return { ...(await siteMetadata({ title: t("title"), path: "/results" })), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default function PublicResultsPage({ searchParams }: { searchParams: Promise<{ r?: string | string[] }> }) {
  return (
    <Suspense fallback={null}>
      <Results searchParams={searchParams} />
    </Suspense>
  );
}

async function Results({ searchParams }: { searchParams: Promise<{ r?: string | string[] }> }) {
  const school = await getCurrentSchool();
  if (!school || school.status !== "ACTIVE") notFound();
  await connection();
  const now = new Date();
  const sdb = forSchool(school.id);
  const settings = await publicResultsSettings(sdb);
  if (!settings.on) notFound();
  const [choices, t, bn] = await Promise.all([publicResultChoices(sdb, now), getTranslations("site.results"), getLocale().then((l) => l === "bn")]);
  const r = (await searchParams).r;
  const wanted = Number(Array.isArray(r) ? r[0] : r);
  const picked = choices.some((c) => c.id === wanted) ? wanted : (choices[0]?.id ?? null);

  return (
    <SiteFrame schoolId={school.id} id="site-results-page" active="results">
      <h1 className="text-3xl font-bold">{t("title")}</h1>
      <p className="mt-2 max-w-[60ch] text-[#56616D]">{settings.needDob ? t("introDob") : t("intro")}</p>
      {choices.length === 0 ? (
        <div className="mt-8 border border-dashed border-[#D5DBE1] p-6" id="results-none">
          <p className="font-semibold">{t("noneTitle")}</p>
          <p className="mt-1 text-sm text-[#56616D]">{t("noneHint")}</p>
        </div>
      ) : (
        <ResultSearch
          choices={choices.map((c) => ({
            id: c.id,
            label: [bn ? c.class.nameBn : c.class.nameEn, c.kind === "FINAL" ? t("final") : c.exam, c.session].filter(Boolean).join(" · "),
            sections: c.sections,
          }))}
          picked={picked}
          needDob={settings.needDob}
          captcha={newCaptcha(school.id, now)}
        />
      )}
    </SiteFrame>
  );
}
