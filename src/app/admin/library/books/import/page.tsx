// /admin/library/books/import — many books at once from a CSV file (T16.1): check line by line,
// then save; a book whose ISBN the library has gets more copies. library.manage.
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { BookImportForm } from "@/components/library/book-forms";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { importBooksAction } from "@/server/library/book-actions";

export default async function BookImportPage() {
  const t = await getTranslations("libraryBooks");
  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/admin/library/books" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("import.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("import.hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Gate />
      </Suspense>
    </div>
  );
}

async function Gate() {
  await requirePermission("library.manage");
  return (
    <Card>
      <CardContent className="pt-6">
        <BookImportForm action={importBooksAction} />
      </CardContent>
    </Card>
  );
}
