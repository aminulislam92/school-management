// /super/settings — platform settings (SUPER_ADMIN): maintenance mode (T7.10), the line at
// the bottom of every PDF, how long login / password reset codes stay valid (T6.12), the mail server (T6.13),
// and the product website's price per student and contact (the main domain's home page).
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { codeMinutes } from "@/server/auth/code-minutes";
import { requirePermission } from "@/server/auth/dal";
import { smtpView } from "@/server/email/smtp-settings";
import { CODE_MINUTES } from "@/server/super/code-rules";
import { maintenanceFromEnv, maintenanceSetting } from "@/server/super/maintenance";
import { toDhakaInput } from "@/server/super/maintenance-schema";
import { clearSmtpAction, saveCodeMinutesAction, saveFooterCreditAction, saveMaintenanceAction, savePdfCreditAction, saveSmtpAction, testSmtpAction } from "@/server/super/platform-settings-actions";
import { footerCreditSetting } from "@/server/super/footer-credit";
import { platformSettings } from "@/server/super/platform-settings";
import { CodeMinutesForm, FooterCreditForm, MaintenanceForm, PdfCreditForm } from "./settings-forms";
import { SmtpForm } from "./smtp-form";
import { ProductSiteForm } from "./product-site-form";
import { productSiteSetting } from "@/server/product/product-site";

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
  const user = await requirePermission("super.manage");
  const t = await getTranslations("superSettings");
  const tp = await getTranslations("superSettingsProduct");
  const [s, m, codes, smtp, credit, product] = await Promise.all([platformSettings(), maintenanceSetting(), codeMinutes(), smtpView(), footerCreditSetting(), productSiteSetting()]);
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
    <Card id="footer-credit">
      <CardHeader>
        <CardTitle className="text-base">{t("footerCredit.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("footerCredit.hint")}</p>
      </CardHeader>
      <CardContent>
        <FooterCreditForm action={saveFooterCreditAction} saved={{ ...credit, url: credit.url ?? "" }} />
      </CardContent>
    </Card>
    <Card id="product-site">
      <CardHeader>
        <CardTitle className="text-base">{tp("title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{tp("hint")}</p>
      </CardHeader>
      <CardContent>
        <ProductSiteForm
          saved={{
            pricePerStudent: String(product.pricePerStudent), yearFreeMonths: String(product.yearFreeMonths), salesPhone: product.salesPhone ?? "", salesEmail: product.salesEmail ?? "",
            offerOn: product.offerOn ? "on" : "", offerTitle: product.offerTitle ?? "", offerBody: product.offerBody ?? "", offerEndsAt: product.offerEndsAt ?? "",
          }}
        />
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
    <Card id="smtp">
      <CardHeader>
        <CardTitle className="text-base">{t("smtp.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("smtp.hint")}</p>
      </CardHeader>
      <CardContent>
        <SmtpForm view={{ ...smtp, testedAt: smtp.testedAt?.toISOString() ?? null, myEmail: user.email ?? null }} save={saveSmtpAction} clear={clearSmtpAction} test={testSmtpAction} />
      </CardContent>
    </Card>
    </>
  );
}
