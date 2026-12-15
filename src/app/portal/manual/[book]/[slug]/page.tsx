// /portal/manual/<book>/<chapter> — one chapter of the guardian's or student's manual: the steps in
// plain words, "দেখিয়ে দিন" (a tour on the real portal page) and "ডেমোতে চেষ্টা করুন" when the chapter
// has them, and the previous and next chapter.
import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, ChevronLeft, ChevronRight, FlaskConical, MousePointerClick } from "lucide-react";
import { ManualBody } from "@/components/manual/manual-body";
import { ManualMock } from "@/components/manual/manual-mock";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { can, type Permission } from "@/server/auth/permissions";
import { isBook } from "@/server/manual/books";
import { bookChapters, demoLoginHref, readableChapter } from "@/server/manual/manual";
import { mockScreen } from "@/server/manual/shots";
import { requirePortal } from "@/server/portal/children";

export default function PortalManualChapterPage({ params }: { params: Promise<{ book: string; slug: string }> }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-[30rem] w-full" />}>
        <Chapter params={params} />
      </Suspense>
    </div>
  );
}

async function Chapter({ params }: { params: Promise<{ book: string; slug: string }> }) {
  const p = await requirePortal();
  const { book, slug } = await params;
  if (!isBook(book)) notFound();
  const c = readableChapter(p.user.roles, book, slug);
  if (!c) notFound();
  const t = await getTranslations("manual");
  const list = bookChapters(book);
  const at = list.findIndex((x) => x.slug === slug);
  const [prev, next] = [list[at - 1], list[at + 1]];
  const mayDo = !c.permission || can(p.user.roles, c.permission as Permission);
  const tourHref = c.page && c.tour.length && mayDo ? `${c.page}?tour=${c.slug}` : null;
  // T24.2: a picture of the page to practise on (npm run manual:shots), when one was taken
  const mock = mockScreen(c.slug, c.tour);
  const h = await headers();
  const demo = c.demo ? await demoLoginHref(h.get("host") ?? "", h.get("x-forwarded-proto") ?? "http", p.school.id, c.demo) : null;

  return (
    <>
      <div>
        <Link href="/portal/manual" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("title")}</Link>
        <h1 className="mt-2 text-2xl font-semibold" id="manual-title">{c.title}</h1>
      </div>
      {(tourHref || demo) && (
        <div className="flex flex-wrap gap-2">
          {tourHref && (
            <Link href={tourHref} id="manual-tour" className={buttonVariants({ className: "gap-2" })}>
              <MousePointerClick className="size-4" aria-hidden />{t("show")}
            </Link>
          )}
          {demo && (
            <a href={demo} target="_blank" rel="noopener" id="manual-demo" className={buttonVariants({ variant: "outline", className: "gap-2" })} title={t("demoHint")}>
              <FlaskConical className="size-4" aria-hidden />{t("demo")}
            </a>
          )}
        </div>
      )}
      <article className="rounded-xl border bg-card p-5 sm:p-7"><ManualBody blocks={c.blocks} /></article>
      {mock && <ManualMock screen={mock} />}
      <nav className="flex justify-between gap-3 text-sm" aria-label={t("chaptersNav")}>
        {prev ? <Link href={`/portal/manual/${book}/${prev.slug}`} className="inline-flex items-center gap-1 hover:underline"><ChevronLeft className="size-4" />{prev.title}</Link> : <span />}
        {next && <Link href={`/portal/manual/${book}/${next.slug}`} className="inline-flex items-center gap-1 text-right hover:underline">{next.title}<ChevronRight className="size-4" /></Link>}
      </nav>
    </>
  );
}
