// /admin/library/books?q=&page= — the library's books (T16.1): searched by title, author, ISBN or an
// accession number; copies in the library and on the shelf now. library.manage.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { FileUp, Plus, Search, Tags } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { BOOKS_PAGE_SIZE, listBooks } from "@/server/library/books";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function BooksPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
      <Books searchParams={searchParams} />
    </Suspense>
  );
}

async function Books({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("library.manage");
  const t = await getTranslations("libraryBooks");
  const format = await getFormatter();
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 60);
  const asked = Number(one(sp.page));
  const page = Number.isInteger(asked) && asked >= 1 && asked <= 10_000 ? asked : 1;
  const { sdb } = await getSchoolDb();
  const { total, rows } = await listBooks(sdb, { q, page });
  const pages = Math.max(1, Math.ceil(total / BOOKS_PAGE_SIZE));
  const href = (p: number) => `/admin/library/books?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/library/books/labels" className={buttonVariants({ variant: "outline", size: "sm" })} id="books-labels-link"><Tags className="size-4" />{t("labels")}</Link>
          <Link href="/admin/library/books/import" className={buttonVariants({ variant: "outline", size: "sm" })} id="books-import-link"><FileUp className="size-4" />{t("fromCsv")}</Link>
          <Link href="/admin/library/books/new" className={buttonVariants({ size: "sm" })} id="book-new"><Plus className="size-4" />{t("new")}</Link>
        </div>
      </div>
      <form className="flex max-w-xl gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder={t("searchPh")} aria-label={t("search")} />
        <Button type="submit" variant="outline"><Search className="size-4" />{t("search")}</Button>
      </form>
      {rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="books-none">{q ? t("noneFound") : t("none")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t("count", { n: total })}</p>
          <ul className="divide-y rounded-md border" id="books-list">
            {rows.map((b) => (
              <li key={b.id}>
                <Link href={`/admin/library/books/${b.id}`} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-muted/50", !b.isActive && "opacity-60")}>
                  <span className="font-medium">{b.title}</span>
                  {b.edition && <span className="text-xs text-muted-foreground">({b.edition})</span>}
                  {b.author && <span className="text-muted-foreground">{b.author}</span>}
                  {b.category && <Badge variant="outline">{b.category}</Badge>}
                  {!b.isActive && <Badge variant="outline">{t("inactive")}</Badge>}
                  <span className={cn("ml-auto text-xs tabular-nums", b.available === 0 && b.copies > 0 && "text-destructive")}>{t("copiesLine", { available: b.available, copies: b.copies })}</span>
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="flex items-center gap-2 text-sm">
              {page > 1 && <Link href={href(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("prev")}</Link>}
              <span className="text-muted-foreground">{t("pageOf", { page: format.number(page), pages: format.number(pages) })}</span>
              {page < pages && <Link href={href(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("next")}</Link>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
