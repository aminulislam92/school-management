// /admin/settings/payments — how parents pay (ADMIN): the school's own SSLCommerz store and bKash
// merchant account, and cash at the office; each switched on apart for the admission application
// fee (T6.10) and for monthly and other fees in the guardian portal.
import { Suspense } from "react";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { paySettings } from "@/server/admission/payments";
import { PaySettingsForm } from "../../admission/_components/pay-settings-form";

export default async function PaymentsSettingsPage() {
  const t = await getTranslations("onlineAdmission.paySettings");
  return (
    <div className="max-w-3xl space-y-4" id="payments-settings">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  await requirePermission("settings.manage");
  const { sdb } = await getSchoolDb();
  const s = await paySettings(sdb);
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  const initial = {
    instructions: s?.instructions ?? "", cashEnabled: !s || s.cashEnabled ? "on" : "",
    feeInstructions: s?.feeInstructions ?? "", feeCashEnabled: !s || s.feeCashEnabled ? "on" : "", feeSslEnabled: s?.feeSslEnabled ? "on" : "", feeBkashEnabled: s?.feeBkashEnabled ? "on" : "", sslStoreId: s?.sslStoreId ?? "",
    sslEnabled: s?.sslEnabled ? "on" : "", sslSandbox: s ? (s.sslSandbox ? "on" : "") : "on",
    bkashAppKey: s?.bkashAppKey ?? "", bkashUsername: s?.bkashUsername ?? "",
    bkashEnabled: s?.bkashEnabled ? "on" : "", bkashSandbox: s ? (s.bkashSandbox ? "on" : "") : "on",
    spgEnabled: s?.spgEnabled ? "on" : "", feeSpgEnabled: s?.feeSpgEnabled ? "on" : "", spgUsername: s?.spgUsername ?? "", spgAccountNo: s?.spgAccountNo ?? "",
    spgSandbox: s ? (s.spgSandbox ? "on" : "") : "on",
  };
  return (
    <Card>
      <CardContent>
        <PaySettingsForm initial={initial} saved={{ sslPass: !!s?.hasPass, bkashSecret: !!s?.hasBkashSecret, bkashPassword: !!s?.hasBkashPassword, spgPassword: !!s?.hasSpgPassword }} callbackBase={`${proto}://${h.get("host") ?? ""}`} devDemo={process.env.NODE_ENV !== "production"} />
      </CardContent>
    </Card>
  );
}
