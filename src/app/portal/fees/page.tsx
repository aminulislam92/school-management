// /portal/fees — the chosen child's invoices (fee, discount, late fee, paid, due) and receipts,
// year by year (US-9.1, T5.16). Guardians; students only when the school allows it.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { dateOnly } from "@/lib/dates";
import { studentFees } from "@/server/fees/student-fees";
import { requirePortal } from "@/server/portal/children";
import { portalFeesAllowed } from "@/server/portal/fees";
import { NoChild } from "../_components/no-child";

export default function PortalFeesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Fees />
    </Suspense>
  );
}

const STATUS_STYLE: Record<string, string> = { PAID: "text-emerald-700 dark:text-emerald-400", PARTIAL: "text-amber-700 dark:text-amber-400", UNPAID: "text-destructive", CANCELLED: "text-muted-foreground line-through" };

async function Fees() {
  const p = await requirePortal("fees");
  if (!(await portalFeesAllowed(p.sdb, p.user.roles))) notFound();
  if (!p.child) return <NoChild />;
  const t = await getTranslations("portalFees");
  const tr = await getTranslations("receipt");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const day = (d: Date | string) => format.dateTime(typeof d === "string" ? dateOnly(d) : d, { dateStyle: "medium", timeZone: typeof d === "string" ? "UTC" : "Asia/Dhaka" });
  const f = await studentFees(p.sdb, p.child.studentId);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <div className="grid grid-cols-2 gap-3" id="fee-tiles">
        <div className="rounded-lg border p-3">
          <div className="text-xs text-muted-foreground">{t("due")}</div>
          <div className={cn("text-xl font-semibold tabular-nums", Number(f.due) > 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400")}>{Number(f.due) > 0 ? taka(f.due) : t("noDue")}</div>
        </div>
        <div className="rounded-lg border p-3">
          <div className="text-xs text-muted-foreground">{t("paid")}</div>
          <div className="text-xl font-semibold tabular-nums">{taka(f.paid)}</div>
        </div>
      </div>
      {Number(f.due) > 0 && <p className="text-sm text-muted-foreground">{t("payAtSchool")}</p>}
      {f.years.length === 0 && <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="fees-none">{t("none")}</p>}
      {f.years.map((y) => (
        <Card key={y.enrollmentId} data-session={y.session}>
          <CardHeader>
            <CardTitle className="text-base">{t("year", { session: y.session, cls: bn ? y.class.nameBn : y.class.nameEn, section: y.section })}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {y.invoices.length > 0 && (
              <ul className="divide-y text-sm" data-list="invoices">
                {[...y.invoices].reverse().map((i) => (
                  <li key={i.id} className="py-2" data-invoice={i.id}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium">{i.title}</span>
                      <span className={cn("shrink-0 text-xs font-medium", STATUS_STYLE[i.status])}>{t(`statuses.${i.status}`)}</span>
                    </div>
                    <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
                      <span>{t("dueDate", { date: day(i.dueDate) })}</span>
                      <span className="tabular-nums">
                        {t("feeLine", { fee: taka(i.fee), paid: taka(i.paid) })}
                        {Number(i.discount) !== 0 && ` · ${t("discount", { amount: taka(i.discount.replace("-", "")) })}`}
                        {Number(i.late) > 0 && ` · ${t("late", { amount: taka(i.late) })}`}
                      </span>
                    </div>
                    {Number(i.due) > 0 && <div className="text-right text-sm font-medium tabular-nums text-destructive">{t("left", { amount: taka(i.due) })}</div>}
                  </li>
                ))}
              </ul>
            )}
            {y.payments.length > 0 && (
              <div className="space-y-1">
                <p className="text-sm font-medium">{t("receipts")}</p>
                <ul className="divide-y rounded-md border text-sm" data-list="payments">
                  {y.payments.map((r) => (
                    <li key={r.id}>
                      <Link href={`/portal/payments/${r.id}`} className="flex items-center gap-3 px-3 py-2" data-payment={r.id}>
                        <span className="min-w-0 flex-1">
                          <span className="block font-mono text-xs">{r.receiptNo}</span>
                          <span className="block text-xs text-muted-foreground">{day(r.paidAt)} · {tr(`methods.${r.method}`)}</span>
                        </span>
                        <span className={cn("font-medium tabular-nums", r.status !== "VALID" && "text-muted-foreground line-through")}>{taka(r.amount)}</span>
                        {r.status !== "VALID" && <Badge variant="outline">{t("void")}</Badge>}
                        <ChevronRight className="size-4 text-muted-foreground" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
