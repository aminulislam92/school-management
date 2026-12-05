// /admin/fees/transport — the transport fee (T17.3): each route's fee a month and (by distance) a
// stop's own; billing up to this month for everyone who rides (months not billed yet — the 1st-of-
// the-month job does the same). fee.setup and the transport module.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { BillTransportForm, RouteFeeForm } from "@/components/transport/fee-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { billTransportAction, saveRouteFeesAction } from "@/server/transport/fee-actions";
import { previewTransport, routeFees } from "@/server/transport/fees";

export default function TransportFeesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-4xl" />}>
      <Fees />
    </Suspense>
  );
}

async function Fees() {
  await requirePermission("fee.setup");
  await requireFeature("transport");
  await connection(); // "this month"
  const t = await getTranslations("transportFees");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  const today = toDhakaYmd(new Date());
  const [routes, preview] = await Promise.all([routeFees(sdb), previewTransport(sdb, today)]);
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">{t("feesTitle")}</CardTitle></CardHeader>
        <CardContent>
          {routes.length === 0 ? (
            <p className="text-sm text-muted-foreground" id="transport-fees-none">
              {t("noRoutes")} <Link href="/admin/transport/routes" className="underline">{t("toRoutes")}</Link>
            </p>
          ) : (
            <div className="divide-y [&>*]:py-4 [&>*:first-child]:pt-0">
              {routes.map((r) => <RouteFeeForm key={r.id} action={saveRouteFeesAction.bind(null, r.id)} route={r} />)}
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">{t("feesHint")}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">{t("billTitle")}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {preview.off ? (
            <p className="text-muted-foreground" id="transport-fee-off">{t("typeOff")}</p>
          ) : (
            <>
              <p id="transport-preview">{t("preview", { n: preview.count, total: taka(preview.total) })}</p>
              {preview.noFee > 0 && <p className="text-amber-700 dark:text-amber-400" id="transport-nofee">{t("noFee", { n: preview.noFee })}</p>}
              {preview.already > 0 && <p className="text-muted-foreground">{t("already", { n: preview.already })}</p>}
              <BillTransportForm action={billTransportAction} count={preview.count} />
              <p className="text-xs text-muted-foreground">{t("billHint")}</p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
