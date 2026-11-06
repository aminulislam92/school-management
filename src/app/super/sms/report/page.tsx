// /super/sms/report?month=2026-11 — the platform's SMS money (SUPER_ADMIN, T5.7a): per school,
// SMS parts sent, what that earned at the credit price, what sending cost (phones / provider),
// profit, and what was paid for credits that month. Plus the credit price and the packages.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Filter, Power } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/server/auth/dal";
import { margin } from "@/server/sms/profit";
import { isMonth, lastMonths, listPackages, monthOf, smsMoneyReport } from "@/server/super/sms-report";
import { saveCreditPriceAction, savePackageAction, setPackageActiveAction } from "@/server/super/sms-report-actions";
import { PackageForm, PriceForm } from "./money-forms";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function SmsReportPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("smsMoney");
  return (
    <div className="space-y-6">
      <Link href="/super/sms" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-6xl" />}>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Report({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("super.manage");
  const t = await getTranslations("smsMoney");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  await connection();
  const now = new Date();
  const asked = one((await searchParams).month);
  const month = isMonth(asked) ? asked : monthOf(now);
  const [r, packages] = await Promise.all([smsMoneyReport(month), listPackages()]);
  const taka = (p: number) => format.number(p / 100, { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const n = (x: number) => format.number(x);
  const monthName = (m: string) => format.dateTime(new Date(`${m}-15T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });
  const tot = r.total;

  return (
    <div className="max-w-6xl space-y-6">
      <form action="/super/sms/report" className="flex items-end gap-2" id="month-form">
        <div className="space-y-1">
          <label htmlFor="month" className="block text-xs text-muted-foreground">{t("month")}</label>
          <select key={month} id="month" name="month" defaultValue={month} className={selectClass}>
            {lastMonths(now).map((m) => (
              <option key={m} value={m}>{monthName(m)}</option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline">
          <Filter className="size-4" />
          {t("show")}
        </Button>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5" id="money-tiles">
        {[
          { k: "parts", v: n(tot.parts) },
          { k: "earned", v: taka(tot.earned) },
          { k: "cost", v: taka(tot.cost), sub: t("costSplit", { phones: taka(tot.phoneCost), provider: taka(tot.providerCost) }) },
          { k: "profit", v: taka(tot.profit), sub: t("marginLine", { pct: format.number(margin(tot.profit, tot.earned), { style: "percent", maximumFractionDigits: 0 }) }), good: tot.profit > 0, bad: tot.profit < 0 },
          { k: "cash", v: taka(tot.cash), sub: t("boughtLine", { credits: tot.boughtCredits }) },
        ].map((x) => (
          <div key={x.k} className="rounded-lg border p-3" data-tile={x.k}>
            <div className="text-xs text-muted-foreground">{t(`tiles.${x.k}`)}</div>
            <div className={cn("text-xl font-semibold tabular-nums", x.good && "text-emerald-700 dark:text-emerald-400", x.bad && "text-destructive")}>{x.v}</div>
            {x.sub && <div className="text-xs text-muted-foreground">{x.sub}</div>}
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("phoneShare", { phone: tot.phoneParts, provider: tot.providerParts, price: taka(r.price) })}</p>

      {r.rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="money-empty">{t("none", { month: monthName(month) })}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="money-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("school")}</TableHead>
                <TableHead className="text-right">{t("cols.parts")}</TableHead>
                <TableHead className="text-right">{t("cols.phones")}</TableHead>
                <TableHead className="text-right">{t("cols.earned")}</TableHead>
                <TableHead className="text-right">{t("cols.cost")}</TableHead>
                <TableHead className="text-right">{t("cols.profit")}</TableHead>
                <TableHead className="text-right">{t("cols.cash")}</TableHead>
                <TableHead className="text-right">{t("cols.balance")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.rows.map((x) => (
                <TableRow key={x.schoolId} data-school={x.school.code}>
                  <TableCell>
                    <Link href={`/super/schools/${x.schoolId}`} className="font-medium underline-offset-4 hover:underline">{bn ? x.school.nameBn : x.school.nameEn}</Link>
                    {x.failed > 0 && <span className="ml-2 text-xs text-destructive">{t("failedN", { n: x.failed })}</span>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{n(x.parts)}</TableCell>
                  <TableCell className="text-right tabular-nums">{x.parts ? format.number(x.phoneParts / x.parts, { style: "percent", maximumFractionDigits: 0 }) : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{taka(x.earned)}</TableCell>
                  <TableCell className="text-right tabular-nums">{taka(x.cost)}</TableCell>
                  <TableCell className={cn("text-right font-medium tabular-nums", x.profit < 0 && "text-destructive")}>{taka(x.profit)}</TableCell>
                  <TableCell className="text-right tabular-nums">{x.cash ? taka(x.cash) : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(x.school.setting?.smsCreditBalance ?? 0)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>{t("total")}</TableCell>
                <TableCell className="text-right tabular-nums">{n(tot.parts)}</TableCell>
                <TableCell className="text-right tabular-nums">{tot.parts ? format.number(tot.phoneParts / tot.parts, { style: "percent", maximumFractionDigits: 0 }) : "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{taka(tot.earned)}</TableCell>
                <TableCell className="text-right tabular-nums">{taka(tot.cost)}</TableCell>
                <TableCell className="text-right tabular-nums">{taka(tot.profit)}</TableCell>
                <TableCell className="text-right tabular-nums">{taka(tot.cash)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("priceTitle")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("priceHint")}</p>
          </CardHeader>
          <CardContent>
            <PriceForm action={saveCreditPriceAction} pricePaisa={r.price} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("packagesTitle")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("packagesHint")}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            {packages.length > 0 && (
              <ul className="divide-y rounded-md border text-sm" id="packages">
                {packages.map((p) => (
                  <li key={p.id} className={cn("flex flex-wrap items-center justify-between gap-2 px-3 py-2", !p.isActive && "text-muted-foreground")}>
                    <span>
                      <span className="font-medium">{p.name}</span> · {t("packageLine", { credits: p.credits, price: taka(p.pricePaisa), each: taka(p.pricePaisa / p.credits) })}
                      {!p.isActive && <Badge variant="secondary" className="ml-2">{t("off")}</Badge>}
                    </span>
                    <form action={setPackageActiveAction.bind(null, p.id, !p.isActive)}>
                      <Button type="submit" size="sm" variant="ghost">
                        <Power className="size-3.5" />
                        {p.isActive ? t("turnOff") : t("turnOn")}
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <PackageForm action={savePackageAction} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
