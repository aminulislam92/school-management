// /super/settings — platform settings (SUPER_ADMIN): the line at the bottom of every PDF.
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { savePdfCreditAction } from "@/server/super/platform-settings-actions";
import { platformSettings } from "@/server/super/platform-settings";
import { PdfCreditForm } from "./settings-forms";

export default async function SettingsPage() {
  const t = await getTranslations("superSettings");
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  await requirePermission("super.manage");
  const t = await getTranslations("superSettings");
  const s = await platformSettings();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("pdfCredit.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("pdfCredit.hint")}</p>
      </CardHeader>
      <CardContent>
        <PdfCreditForm action={savePdfCreditAction} saved={s.pdfCredit} />
      </CardContent>
    </Card>
  );
}
