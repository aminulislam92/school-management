// /admin/library/books/[id] — one book (T16.1): change it (or set it inactive), its copies (shelf,
// condition, available / lost / withdrawn; on loan comes from lending), more copies. library.manage.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft, Tags } from "lucide-react";
import { AddCopiesForm, BookForm, CopyRow } from "@/components/library/book-forms";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { addCopiesAction, saveBookAction, updateCopyAction } from "@/server/library/book-actions";
import { getBook } from "@/server/library/books";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function BookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-4xl" />}>
      <OneBook params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function OneBook({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  await requirePermission("library.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const b = await getBook(sdb, id);
  if (!b) notFound();
  const t = await getTranslations("libraryBooks");
  const format = await getFormatter();
  const made = Number((await searchParams).new ?? 0);
  const count = (s: string) => b.copies.filter((c) => c.status === s).length;

  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/admin/library/books" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{b.title}</h1>
        <p className="text-sm text-muted-foreground">
          {t("copiesSummary", { all: b.copies.length, available: count("AVAILABLE"), onLoan: count("ON_LOAN"), lost: count("LOST"), withdrawn: count("WITHDRAWN") })}
        </p>
        <Link href={`/admin/library/books/labels?book=${b.id}`} className={buttonVariants({ variant: "outline", size: "sm" }) + " mt-2"} id="book-labels-link"><Tags className="size-4" />{t("labels")}</Link>
        {made > 0 && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="book-made">{t("made", { n: made })}</p>}
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">{t("copiesTitle")}</CardTitle></CardHeader>
        <CardContent>
          {b.copies.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noCopies")}</p>
          ) : (
            <div className="divide-y" id="copies-list">
              {b.copies.map((c) => (
                <div key={c.id}>
                  <CopyRow action={updateCopyAction.bind(null, c.id)} copy={c} />
                  {(c.source || c.acquiredOn) && (
                    <p className="pb-2 pl-22 text-xs text-muted-foreground">
                      {[c.source ? t(`sources.${c.source}`) : null, c.acquiredOn ? format.dateTime(c.acquiredOn, { dateStyle: "medium", timeZone: "UTC" }) : null].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">{t("addCopies")}</CardTitle></CardHeader>
        <CardContent><AddCopiesForm action={addCopiesAction.bind(null, b.id)} /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">{t("editTitle")}</CardTitle></CardHeader>
        <CardContent>
          <BookForm
            action={saveBookAction}
            id={b.id}
            saved={{
              title: b.title, author: b.author ?? "", publisher: b.publisher ?? "", edition: b.edition ?? "", year: b.year ? String(b.year) : "", isbn: b.isbn ?? "",
              language: b.language ?? "", category: b.category ?? "", price: b.price ? b.price.toFixed(2) : "", notes: b.notes ?? "", isActive: b.isActive ? "on" : "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
