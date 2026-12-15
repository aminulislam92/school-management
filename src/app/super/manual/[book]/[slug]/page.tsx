// /super/manual/super/<chapter> — one chapter of the super admin's book: the steps in plain words,
// "দেখিয়ে দিন" (a tour on the real page) when it has one, and the previous and next chapter.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, ChevronLeft, ChevronRight, MousePointerClick } from "lucide-react";
import { ManualBody } from "@/components/manual/manual-body";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { bookChapters, readableChapter } from "@/server/manual/manual";

export default function SuperManualChapterPage({ params }: { params: Promise<{ book: string; slug: string }> }) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<Skeleton className="h-[30rem] w-full" />}>
        <Chapter params={params} />
      </Suspense>
    </div>
  );
}

async function Chapter({ params }: { params: Promise<{ book: string; slug: string }> }) {
  const user = await requirePermission("super.manage");
  const { book, slug } = await params;
  if (book !== "super") notFound();
  const c = readableChapter(user.roles, book, slug);
  if (!c) notFound();
  const t = await getTranslations("manual");
  const list = bookChapters(book);
  const at = list.findIndex((x) => x.slug === slug);
  const [prev, next] = [list[at - 1], list[at + 1]];
  const tourHref = c.page && c.tour.length ? `${c.page}?tour=${c.slug}` : null;

  return (
    <>
      <div>
        <Link href="/super/manual" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("books.super.name")}</Link>
        <h1 className="mt-2 text-2xl font-semibold" id="manual-title">{c.title}</h1>
      </div>
      {tourHref && (
        <div className="flex flex-wrap gap-2">
          <Link href={tourHref} id="manual-tour" className={buttonVariants({ className: "gap-2" })}>
            <MousePointerClick className="size-4" aria-hidden />{t("show")}
          </Link>
        </div>
      )}
      <article className="rounded-xl border bg-card p-5 sm:p-7"><ManualBody blocks={c.blocks} /></article>
      <nav className="flex justify-between gap-3 text-sm" aria-label={t("chaptersNav")}>
        {prev ? <Link href={`/super/manual/super/${prev.slug}`} className="inline-flex items-center gap-1 hover:underline"><ChevronLeft className="size-4" />{prev.title}</Link> : <span />}
        {next && <Link href={`/super/manual/super/${next.slug}`} className="inline-flex items-center gap-1 text-right hover:underline">{next.title}<ChevronRight className="size-4" /></Link>}
      </nav>
    </>
  );
}
