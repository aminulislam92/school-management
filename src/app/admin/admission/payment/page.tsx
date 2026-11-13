// /admin/admission/payment — where the school takes the online admission fee (ADMIN, T6.10).
import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { paySettings } from "@/server/admission/payments";
import { PaySettingsForm } from "../_components/pay-settings-form";

export default async function PaymentSettingsPage() {
  const t = await getTranslations("onlineAdmission.paySettings");
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/admission" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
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
  await requirePermission("admission.manage"); // and the plan has the module
  const { sdb } = await getSchoolDb();
  const s = await paySettings(sdb);
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  const initial = {
    instructions: s?.instructions ?? "", cashEnabled: !s || s.cashEnabled ? "on" : "", sslStoreId: s?.sslStoreId ?? "",
    sslEnabled: s?.sslEnabled ? "on" : "", sslSandbox: s ? (s.sslSandbox ? "on" : "") : "on",
    bkashAppKey: s?.bkashAppKey ?? "", bkashUsername: s?.bkashUsername ?? "",
    bkashEnabled: s?.bkashEnabled ? "on" : "", bkashSandbox: s ? (s.bkashSandbox ? "on" : "") : "on",
  };
  return (
    <Card>
      <CardContent>
        <PaySettingsForm initial={initial} saved={{ sslPass: !!s?.hasPass, bkashSecret: !!s?.hasBkashSecret, bkashPassword: !!s?.hasBkashPassword }} callbackBase={`${proto}://${h.get("host") ?? ""}`} devDemo={process.env.NODE_ENV !== "production"} />
      </CardContent>
    </Card>
  );
}
