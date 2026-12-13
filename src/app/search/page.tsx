// /search?q=… on a school's website — what the search box finds (src/server/school/site-search.ts),
// kind by kind: the site's pages, admission, notices, teachers and staff, the committee, facilities,
// photos, videos; the words in bold. Not for search engines (noindex).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Search } from "lucide-react";
import type { Metadata } from "next";
import { getCurrentSchool } from "@/lib/tenant";
import { siteMetadata } from "@/server/school/seo";
import { siteSearch, type SearchHit, type SearchKind } from "@/server/school/site-search";
import { SEARCH_MAX, searchTerms } from "@/server/school/site-search-rules";
import { SiteFrame } from "../_site/site-frame";
import { Marked } from "../_site/marked";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.search");
  return { ...(await siteMetadata({ title: t("title"), path: "/search" })), robots: { index: false, follow: true } };
}

export default function PublicSearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  return (
    <Suspense fallback={null}>
      <Results searchParams={searchParams} />
    </Suspense>
  );
}

const ORDER: SearchKind[] = ["page", "admission", "notice", "person", "member", "facility", "photo", "video"];

async function Results({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const school = await getCurrentSchool();
  if (!school || school.status !== "ACTIVE") notFound();
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw ?? "").slice(0, SEARCH_MAX * 2).trim();
  const terms = searchTerms(q);
  await connection();
  const hits = terms ? await siteSearch(school.id, terms, new Date()) : [];
  const t = await getTranslations("site.search");
  const tp = await getTranslations("site.side.item");
  const format = await getFormatter();
  const groups = ORDER.map((kind) => ({ kind, rows: hits.filter((h) => h.kind === kind) })).filter((g) => g.rows.length);

  const row = (h: SearchHit) => (
    <li key={h.id}>
      <Link href={h.href} className="block px-1 py-3.5 hover:bg-[var(--site-tint)] focus-visible:outline-2 focus-visible:outline-[var(--site-main)]">
        <span className="block font-semibold leading-snug text-[#17212B]">{h.pageKey ? tp(h.pageKey) : <Marked text={h.title || t("untitled")} terms={terms!} />}</span>
        {(h.sub || h.date) && (
          <span className="mt-0.5 block text-sm text-[#56616D]">
            {h.sub && <Marked text={h.sub} terms={terms!} />}
            {h.sub && h.date && " · "}
            {h.date && (
              <>
                {h.kind === "admission" && `${t("applyBy")} `}
                {/* photos and videos: a calendar day (stored as UTC midnight); notices, admission: a moment, in Dhaka */}
                <time dateTime={h.date.toISOString()}>{format.dateTime(h.date, { dateStyle: "medium", timeZone: h.kind === "photo" || h.kind === "video" ? "UTC" : "Asia/Dhaka" })}</time>
              </>
            )}
          </span>
        )}
        {h.text && <span className="mt-1 block text-sm leading-6 text-[#3E4954]"><Marked text={h.text} terms={terms!} /></span>}
      </Link>
    </li>
  );

  return (
    <SiteFrame schoolId={school.id} id="site-search-results">
      <h1 className="text-3xl font-bold">{t("title")}</h1>
      <form action="/search" role="search" className="mt-5 flex max-w-xl gap-2">
        <input type="search" name="q" defaultValue={q} maxLength={SEARCH_MAX} aria-label={t("label")} placeholder={t("placeholder")}
          className="h-11 min-w-0 flex-1 border border-[#C9D1D9] bg-white px-3 text-base outline-none focus:border-[var(--site-main)] focus:ring-2 focus:ring-[var(--site-main)]/25" />
        <button type="submit" className="inline-flex h-11 items-center gap-2 bg-[var(--site-main)] px-4 font-semibold text-white hover:bg-[var(--site-deep)]">
          <Search className="size-4" aria-hidden />{t("go")}
        </button>
      </form>
      {!terms ? (
        q && <p className="mt-6 text-[#56616D]">{t("short")}</p>
      ) : hits.length === 0 ? (
        <div className="mt-8 border border-dashed border-[#D5DBE1] p-6">
          <p className="font-semibold">{t("none", { q })}</p>
          <p className="mt-1 text-sm text-[#56616D]">{t("tips")}</p>
        </div>
      ) : (
        <>
          <p className="mt-6 text-[#56616D]" role="status">{t("found", { q, n: hits.length })}</p>
          <div className="mt-4 space-y-8">
            {groups.map((g) => (
              <section key={g.kind} aria-labelledby={`search-${g.kind}`}>
                <h2 id={`search-${g.kind}`} className="mb-1 border-b-2 border-[var(--site-main)] pb-1.5 text-lg font-semibold">
                  {t(`kinds.${g.kind}`)} <span className="text-sm font-normal text-[#56616D]">({format.number(g.rows.length)})</span>
                </h2>
                <ul className="divide-y divide-[#E2E6EA]">{g.rows.map(row)}</ul>
              </section>
            ))}
          </div>
        </>
      )}
    </SiteFrame>
  );
}
