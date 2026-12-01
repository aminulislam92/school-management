// /admin/library/books/new — a new book and its copies (T16.1): the school's accession numbers, or
// the next running ones. library.manage.
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { BookForm } from "@/components/library/book-forms";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { saveBookAction } from "@/server/library/book-actions";

export default async function NewBookPage() {
  const t = await getTranslations("libraryBooks");
  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/library/books" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <h1 className="text-2xl font-semibold">{t("newTitle")}</h1>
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
        <BookForm action={saveBookAction} saved={{ count: "1", condition: "GOOD" }} />
      </CardContent>
    </Card>
  );
}
