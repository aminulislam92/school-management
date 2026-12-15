// /portal/manual — the guardian's and the student's user manual (books.ts): the chapters of their
// own book(s), in order. The "?" in the portal's top bar opens the chapter for the page in view.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { FileDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { booksFor } from "@/server/manual/books";
import { bookChapters } from "@/server/manual/manual";
import { requirePortal } from "@/server/portal/children";

export default async function PortalManualPage() {
  const t = await getTranslations("manual");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("portalHint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Books />
      </Suspense>
    </div>
  );
}

async function Books() {
  const p = await requirePortal();
  const t = await getTranslations("manual");
  const format = await getFormatter();
  const books = booksFor(p.user.roles).filter((b) => bookChapters(b).length > 0);
  if (!books.length) return <p className="rounded-lg border border-dashed p-6 text-muted-foreground">{t("empty")}</p>;
  return (
    <div className="space-y-6">
      {books.map((b) => (
        <section key={b} className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            {books.length > 1 && <h2 className="font-medium">{t(`books.${b}.name`)}</h2>}
            <a href={`/api/pdf/manual/${b}`} target="_blank" rel="noopener" id={`manual-pdf-${b}`} className={buttonVariants({ variant: "outline", size: "sm", className: "gap-2" })} title={t("pdfHint")}><FileDown className="size-4" aria-hidden />{t("pdf")}</a>
          </div>
          <ol className="divide-y rounded-xl border bg-card" id={`manual-chapters-${b}`}>
            {bookChapters(b).map((c, i) => (
              <li key={c.slug}>
                <Link href={`/portal/manual/${b}/${c.slug}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted/50">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{format.number(i + 1)}</span>
                  <span className="min-w-0 flex-1 font-medium">{c.title}</span>
                  {c.tour.length > 0 && <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{t("hasTour")}</span>}
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
