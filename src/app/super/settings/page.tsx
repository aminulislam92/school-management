// /super/settings — platform settings (SUPER_ADMIN): maintenance mode (T7.10), the line at
// the bottom of every PDF, and how long login / password reset codes stay valid (T14.7).
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { codeMinutes } from "@/server/auth/code-minutes";
import { requirePermission } from "@/server/auth/dal";
import { CODE_MINUTES } from "@/server/super/code-rules";
import { maintenanceFromEnv, maintenanceSetting } from "@/server/super/maintenance";
import { toDhakaInput } from "@/server/super/maintenance-schema";
import { saveCodeMinutesAction, saveMaintenanceAction, savePdfCreditAction } from "@/server/super/platform-settings-actions";
import { platformSettings } from "@/server/super/platform-settings";
import { CodeMinutesForm, MaintenanceForm, PdfCreditForm } from "./settings-forms";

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
  const [s, m, codes] = await Promise.all([platformSettings(), maintenanceSetting(), codeMinutes()]);
  const fromEnv = maintenanceFromEnv();
  return (
    <>
    <Card id="maintenance" className={m.on || fromEnv ? "border-amber-400" : undefined}>
      <CardHeader>
        <CardTitle className="text-base">{t("maintenance.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("maintenance.hint")}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {fromEnv && (
          <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            {t("maintenance.fromEnv")}
          </p>
        )}
        <MaintenanceForm action={saveMaintenanceAction} saved={{ on: m.on, note: m.note ?? "", until: toDhakaInput(m.until) }} />
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("pdfCredit.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("pdfCredit.hint")}</p>
      </CardHeader>
      <CardContent>
        <PdfCreditForm action={savePdfCreditAction} saved={s.pdfCredit} />
      </CardContent>
    </Card>
    <Card id="code-minutes">
      <CardHeader>
        <CardTitle className="text-base">{t("codes.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("codes.hint")}</p>
      </CardHeader>
      <CardContent>
        <CodeMinutesForm action={saveCodeMinutesAction} saved={{ otp: String(codes.otp), reset: String(codes.reset) }} limits={CODE_MINUTES} />
      </CardContent>
    </Card>
    </>
  );
}
