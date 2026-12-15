// /super/manual — the super admin's own book of the user manual: its chapters in order. The "?" in
// the panel's top bar opens the chapter for the page in view.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { FileDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { bookChapters } from "@/server/manual/manual";

export default async function SuperManualPage() {
  const t = await getTranslations("manual");
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("books.super.name")}</h1>
        <p className="text-sm text-muted-foreground">{t("books.super.about")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Chapters />
      </Suspense>
    </div>
  );
}

async function Chapters() {
  await requirePermission("super.manage");
  const t = await getTranslations("manual");
  const format = await getFormatter();
  const chapters = bookChapters("super");
  if (!chapters.length) return <p className="rounded-lg border border-dashed p-6 text-muted-foreground">{t("empty")}</p>;
  return (
    <div className="space-y-4">
    <a href={`/api/pdf/manual/super`} target="_blank" rel="noopener" id="manual-pdf" className={buttonVariants({ variant: "outline", size: "sm", className: "gap-2" })} title={t("pdfHint")}><FileDown className="size-4" aria-hidden />{t("pdf")}</a>
    <ol className="divide-y rounded-xl border bg-card" id="manual-chapters">
      {chapters.map((c, i) => (
        <li key={c.slug}>
          <Link href={`/super/manual/super/${c.slug}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted/50">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{format.number(i + 1)}</span>
            <span className="min-w-0 flex-1 font-medium">{c.title}</span>
            {c.tour.length > 0 && <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{t("hasTour")}</span>}
          </Link>
        </li>
      ))}
    </ol>
    </div>
  );
}
