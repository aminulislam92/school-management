// /admin/library/books/labels — print book labels (T16.8): every copy not labelled yet, a list or
// range of accession numbers, or one book's copies (?book=); the sticker sheet (24 or 65 an A4) and
// how many places of a half-used sheet to leave empty. The form opens the PDF
// (/api/pdf/book-labels) in a new tab; printing marks the copies labelled. library.manage.
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { LABEL_LAYOUTS, MAX_LABELS } from "@/server/library/label-layout";

type Search = Promise<{ book?: string }>;

export default function BookLabelsPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full max-w-2xl" />}>
      <Labels searchParams={searchParams} />
    </Suspense>
  );
}

async function Labels({ searchParams }: { searchParams: Search }) {
  await requirePermission("library.manage");
  const t = await getTranslations("bookLabels");
  const { sdb } = await getSchoolDb();
  const bookId = Number((await searchParams).book);
  const book = Number.isInteger(bookId) && bookId > 0 ? await sdb.book.findFirst({ where: { id: bookId }, select: { id: true, title: true, _count: { select: { copies: true } } } }) : null;
  const unlabelled = await sdb.bookCopy.count({ where: { status: { not: "WITHDRAWN" }, labelledAt: null, ...(book ? { bookId: book.id } : {}) } });

  return (
    <div className="max-w-2xl space-y-4">
      <Link href={book ? `/admin/library/books/${book.id}` : "/admin/library/books"} className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{book ? t("titleBook", { title: book.title }) : t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
        <p className="text-sm" id="labels-unlabelled">{t("unlabelled", { n: unlabelled })}</p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <form method="get" action="/api/pdf/book-labels" target="_blank" className="space-y-4" id="labels-form">
            {book ? (
              <input type="hidden" name="book" value={book.id} />
            ) : (
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t("copies")}</span>
                <Input name="copies" placeholder="101-150, 160" inputMode="numeric" />
                <span className="block text-xs text-muted-foreground">{t("copiesHint", { max: MAX_LABELS })}</span>
              </label>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="new" value="1" defaultChecked className="mt-0.5 size-4" />
              <span>{t("onlyNew")}</span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t("layout")}</span>
                <select name="layout" defaultValue="24" className="block h-9 w-full rounded-md border bg-transparent px-2">
                  {(Object.keys(LABEL_LAYOUTS) as (keyof typeof LABEL_LAYOUTS)[]).map((k) => (
                    <option key={k} value={k}>{t(`layouts.l${k}`)}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t("skip")}</span>
                <Input name="skip" type="number" min={0} max={64} defaultValue={0} />
                <span className="block text-xs text-muted-foreground">{t("skipHint")}</span>
              </label>
            </div>
            <Button type="submit" id="labels-print"><Printer className="size-4" />{t("print")}</Button>
            <p className="text-xs text-muted-foreground">{t("printHint")}</p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
