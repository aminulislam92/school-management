// /admin/manual — the user manual (books.ts): the books this user may read, their own first. With
// one book only, straight to it. The admin sees every staff book, to teach the others.
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { BookOpen, ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/auth/dal";
import { STAFF_ROLES } from "@/server/auth/permissions";
import { booksFor, ownBook } from "@/server/manual/books";
import { bookChapters } from "@/server/manual/manual";

export default async function ManualPage() {
  const t = await getTranslations("manual");
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Books />
      </Suspense>
    </div>
  );
}

async function Books() {
  const user = await requireUser([...STAFF_ROLES]);
  const books = booksFor(user.roles).filter((b) => bookChapters(b).length > 0);
  const own = ownBook(user.roles);
  if (books.length === 1) redirect(`/admin/manual/${books[0]}`);
  const t = await getTranslations("manual");
  if (!books.length) return <p className="rounded-lg border border-dashed p-6 text-muted-foreground">{t("empty")}</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {books.map((b) => (
        <li key={b}>
          <Link href={`/admin/manual/${b}`} id={`book-${b}`} className="flex h-full items-start gap-3 rounded-xl border bg-card p-4 hover:bg-muted/50">
            <BookOpen className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 font-medium">
                {t(`books.${b}.name`)}
                {b === own && <span className="rounded bg-primary/10 px-1.5 text-xs text-primary">{t("yours")}</span>}
              </span>
              <span className="block text-sm text-muted-foreground">{t(`books.${b}.about`)}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{t("chapters", { n: bookChapters(b).length })}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 self-center" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
