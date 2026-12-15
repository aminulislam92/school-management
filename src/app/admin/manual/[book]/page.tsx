// /admin/manual/<book> — one book of the user manual: its chapters in order (only for those who may read it).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, FileDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/auth/dal";
import { STAFF_ROLES } from "@/server/auth/permissions";
import { booksFor, isBook } from "@/server/manual/books";
import { bookChapters } from "@/server/manual/manual";

export default function ManualBookPage({ params }: { params: Promise<{ book: string }> }) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Book params={params} />
      </Suspense>
    </div>
  );
}

async function Book({ params }: { params: Promise<{ book: string }> }) {
  const user = await requireUser([...STAFF_ROLES]);
  const { book } = await params;
  if (!isBook(book) || !booksFor(user.roles).includes(book)) notFound();
  const chapters = bookChapters(book);
  const t = await getTranslations("manual");
  const several = booksFor(user.roles).filter((b) => bookChapters(b).length > 0).length > 1;
  return (
    <>
      <div>
        {several && <Link href="/admin/manual" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("allBooks")}</Link>}
        <h1 className="mt-2 text-2xl font-semibold">{t(`books.${book}.name`)}</h1>
        <p className="text-sm text-muted-foreground">{t(`books.${book}.about`)}</p>
        <div className="mt-3"><a href={`/api/pdf/manual/${book}`} target="_blank" rel="noopener" id="manual-pdf" className={buttonVariants({ variant: "outline", size: "sm", className: "gap-2" })} title={t("pdfHint")}><FileDown className="size-4" aria-hidden />{t("pdf")}</a></div>
      </div>
      <ol className="divide-y rounded-xl border bg-card" id="manual-chapters">
        {chapters.map((c, i) => (
          <li key={c.slug}>
            <Link href={`/admin/manual/${book}/${c.slug}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted/50">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{(i + 1).toLocaleString("bn-BD")}</span>
              <span className="min-w-0 flex-1 font-medium">{c.title}</span>
              {c.tour.length > 0 && <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{t("hasTour")}</span>}
            </Link>
          </li>
        ))}
      </ol>
    </>
  );
}
