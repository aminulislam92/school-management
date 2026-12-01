// /admin/fees/library-dues — what staff owe the library (T16.5): card fees and late fines. Accounts
// takes the money at the counter and marks it paid with the receipt number; an admin may waive one
// with a reason. Both logged. (A student's library charges are on their fee bill instead.)
// fee.collect, and the plan's library module.
import { Suspense } from "react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { DueSettleForm } from "@/components/library/desk-forms";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { libraryDues } from "@/server/library/dues";
import { settleDueAction } from "@/server/library/dues-actions";

export default function LibraryDuesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
      <Dues />
    </Suspense>
  );
}

async function Dues() {
  const user = await requirePermission("fee.collect");
  await requireFeature("library");
  const t = await getTranslations("libraryDues");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const { open, settled } = await libraryDues(sdb);
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const taka = (x: { toFixed(n: number): string }) => format.number(Number(x.toFixed(2)), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const total = open.reduce((n, d) => n + Math.round(Number(d.amount.toFixed(2)) * 100), 0);
  const canWaive = can(user.roles, "lateFee.waive");

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      {open.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="dues-none">{t("none")}</p>
      ) : (
        <>
          <p className="text-sm font-medium">{t("total", { n: open.length, amount: format.number(total / 100, { style: "currency", currency: "BDT", maximumFractionDigits: 2 }) })}</p>
          <ul className="divide-y rounded-md border" id="dues-open">
            {open.map((d) => (
              <li key={d.id} className="space-y-2 px-4 py-3 text-sm" data-due={d.id}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">{name(d.staff)}</span>
                  <span className="text-xs text-muted-foreground">{d.staff.designation}</span>
                  <span className="flex-1">{d.description}</span>
                  <span className="font-medium tabular-nums">{taka(d.amount)}</span>
                  <span className="text-xs text-muted-foreground">{format.dateTime(d.createdAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</span>
                </div>
                <DueSettleForm action={settleDueAction.bind(null, d.id)} canWaive={canWaive} />
              </li>
            ))}
          </ul>
        </>
      )}
      {settled.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-medium">{t("settledTitle")}</h2>
          <ul className="divide-y rounded-md border text-sm" id="dues-settled">
            {settled.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 px-4 py-2 text-muted-foreground">
                <span className="text-foreground">{name(d.staff)}</span>
                <span className="flex-1">{d.description}</span>
                <span className="tabular-nums">{taka(d.amount)}</span>
                <Badge variant="outline">{t(`status.${d.status}`)}</Badge>
                <span className="text-xs">{d.status === "PAID" ? t("receipt", { no: d.receiptNo ?? "" }) : d.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
