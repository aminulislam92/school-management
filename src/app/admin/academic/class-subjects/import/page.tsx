// /admin/academic/class-subjects/import — subjects into classes from a CSV file (ADMIN).
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { ClassSubjectImportForm } from "./import-form";

export default async function ClassSubjectImportPage() {
  const t = await getTranslations("classSubjectImport");
  return (
    <div className="max-w-5xl space-y-4">
      <Link href="/admin/academic/class-subjects" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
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
        <ClassSubjectImportForm />
      </CardContent>
    </Card>
  );
}
