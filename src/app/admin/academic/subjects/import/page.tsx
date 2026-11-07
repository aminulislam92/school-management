// /admin/academic/subjects/import — many subjects at once from a CSV file (ADMIN).
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { SubjectImportForm } from "./import-form";

export default async function SubjectImportPage() {
  const t = await getTranslations("subjectImport");
  return (
    <div className="max-w-4xl space-y-4">
      <Link href="/admin/academic/subjects" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Gate />
      </Suspense>
    </div>
  );
}

async function Gate() {
  await requirePermission("academic.manage");
  return (
    <Card>
      <CardContent>
        <SubjectImportForm />
      </CardContent>
    </Card>
  );
}
