// /notices on a school's site — every notice the school put on its website, newest first, 20 a
// page (?page=2), "new" on those under a week old. The menu and the headline strip link here;
// each row opens /notices/<id>.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { publicNotices } from "@/server/school/website";
import { SiteFrame } from "../_site/site-frame";
import { NewSign } from "../_site/site-nav";
import type { Metadata } from "next";
import { siteMetadata } from "@/server/school/seo";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ page?: string }> }): Promise<Metadata> {
  const t = await getTranslations("site.nav");
  const page = Number((await searchParams).page ?? 1);
  return siteMetadata({ title: t("notices"), about: "notices", path: Number.isInteger(page) && page > 1 ? `/notices?page=${page}` : "/notices" });
}

export default function PublicNoticesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  return (
    <Suspense fallback={null}>
      <Notices searchParams={searchParams} />
    </Suspense>
  );
}

async function Notices({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const asked = Number((await searchParams).page ?? 1);
  const page = Number.isInteger(asked) && asked > 0 ? asked : 1;
  await connection();
  const now = new Date();
  const list = await publicNotices(forSchool(school.id), now, page);
  if (page > list.pages) notFound();
  const t = await getTranslations("site.noticeList");
  const tn = await getTranslations("site.nav");
  const weekAgo = now.getTime() - 7 * 24 * 3600_000;
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const pager = "inline-flex items-center gap-1 border border-[#D5DBE1] px-3 py-1.5 text-sm hover:bg-[var(--site-tint)]";

  return (
    <SiteFrame schoolId={school.id} id="notice-list" active="notices">
      <h1 className="text-3xl font-bold">{t("title")}</h1>
      <p className="mt-2 text-[#56616D]">{t("intro", { school: bn ? school.nameBn : school.nameEn })}</p>
      {list.rows.length === 0 ? (
        <p className="mt-8 border border-dashed border-[#D5DBE1] p-6 text-[#56616D]">{t("empty")}</p>
      ) : (
        <ol className="mt-8 divide-y divide-[#E2E6EA] border-y border-[#E2E6EA]">
          {list.rows.map((n) => (
            <li key={n.id}>
              <Link href={`/notices/${n.id}`} className="group grid gap-1 py-4 sm:grid-cols-[9.5rem_1fr_auto] sm:items-baseline sm:gap-4">
                <time className="text-sm text-[#56616D]" dateTime={n.publishedAt!.toISOString()}>
                  {format.dateTime(n.publishedAt!, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}
                </time>
                <span className="font-medium leading-snug group-hover:text-[var(--site-main)] group-hover:underline group-hover:underline-offset-4">
                  {n.publishedAt!.getTime() >= weekAgo && <><NewSign label={tn("new")} />{" "}</>}
                  {n.title}
                </span>
                {n.attachmentUrl && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--site-main)]"><FileText className="size-3.5" aria-hidden />{t("pdf")}</span>
                )}
              </Link>
            </li>
          ))}
        </ol>
      )}
      {list.pages > 1 && (
        <nav className="mt-6 flex items-center justify-between gap-3" aria-label={t("of", { page, pages: list.pages })}>
          {page > 1 ? <Link href={`/notices?page=${page - 1}`} className={pager}><ChevronLeft className="size-4" aria-hidden />{t("prev")}</Link> : <span />}
          <span className="text-sm text-[#56616D]">{t("of", { page, pages: list.pages })}</span>
          {page < list.pages ? <Link href={`/notices?page=${page + 1}`} className={pager}>{t("next")}<ChevronRight className="size-4" aria-hidden /></Link> : <span />}
        </nav>
      )}
    </SiteFrame>
  );
}
