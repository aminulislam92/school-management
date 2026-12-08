// /notices/12 on a school's site — one notice the school put on its public home page (T6.8).
// Anything else (staff notices, drafts, another school's) is simply not found.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft, FileText } from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { getWebsite, publicNoticeById } from "@/server/school/website";
import { fileUrl } from "@/server/storage";
import { SiteFooter, SiteHeader, themeStyle } from "../../_site/site-chrome";
import type { Metadata } from "next";
import { siteMetadata } from "@/server/school/seo";

/** A notice: its own title and the start of its text (T19.1). */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const school = await getCurrentSchool();
  const id = Number((await params).id);
  if (!school || !Number.isInteger(id)) return {};
  await connection(); // "out now" uses the current time
  const notice = await publicNoticeById(forSchool(school.id), id, new Date());
  return notice ? siteMetadata({ title: notice.title, description: notice.body, path: `/notices/${id}` }) : {};
}

export default function PublicNoticePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <Notice params={params} />
    </Suspense>
  );
}

async function Notice({ params }: { params: Promise<{ id: string }> }) {
  const current = await getCurrentSchool();
  if (!current) notFound();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  await connection();
  const sdb = forSchool(current.id);
  const [notice, site, school] = await Promise.all([
    publicNoticeById(sdb, id, new Date()),
    getWebsite(sdb),
    db.school.findUniqueOrThrow({ where: { id: current.id }, select: { nameBn: true, nameEn: true, logoUrl: true, eiin: true, phone: true, email: true, district: true, upazila: true, addressLine: true } }),
  ]);
  if (!notice) notFound();
  const t = await getTranslations("site");
  const format = await getFormatter();
  const pdf = fileUrl(notice.attachmentUrl); // public while the notice is on the website

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#17212B]" style={themeStyle(site?.theme)}>
      <SiteHeader school={school} schoolId={current.id} active="notices" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10" id="public-notice">
        <Link href="/notices" className="inline-flex items-center gap-1 text-sm text-[#56616D] hover:text-[#17212B]"><ArrowLeft className="size-4" />{t("allNotices")}</Link>
        <p className="mt-6 text-sm text-[#56616D]">{format.dateTime(notice.publishedAt!, { dateStyle: "long", timeZone: "Asia/Dhaka" })}</p>
        <h1 className="mt-1 text-3xl font-bold leading-snug">{notice.title}</h1>
        <div className="mt-6 max-w-[68ch] whitespace-pre-line text-[1.05rem] leading-8 text-[#2E3A46]">{notice.body}</div>
        {pdf && (
          <a href={pdf} className="mt-8 inline-flex items-center gap-2 border-2 border-[var(--site-main)] px-4 py-2 font-medium text-[var(--site-main)] hover:bg-[var(--site-tint)]" id="notice-pdf">
            <FileText className="size-4" />{t("openPdf")}
          </a>
        )}
      </main>
      <SiteFooter school={school} schoolId={current.id} />
    </div>
  );
}
