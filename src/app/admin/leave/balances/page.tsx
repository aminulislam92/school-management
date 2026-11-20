// /admin/leave/balances?year=2026 — everyone's leave this year, per kind (admin, T8), with Excel/PDF.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import { ExportLinks } from "@/components/export-links";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { leaveBalanceSheet } from "@/server/staff/leave";
import { LeaveTabs } from "../_components/leave-bits";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function LeaveBalancesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
      <LeaveBalances searchParams={searchParams} />
    </Suspense>
  );
}

async function LeaveBalances({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("leave.approve");
  await connection(); // "this year"
  const t = await getTranslations("leave");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const thisYear = Number(toDhakaYmd(new Date()).slice(0, 4));
  const asked = Number(one((await searchParams).year));
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= thisYear + 1 ? asked : thisYear;
  const r = await leaveBalanceSheet(sdb, year);
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const num = (n: number) => format.number(n);
  const yearHref = (y: number) => `/admin/leave/balances?year=${y}`;

  return (
    <div className="max-w-6xl space-y-6">
      <LeaveTabs admin />
      <div>
        <h1 className="text-2xl font-semibold">{t("balancesTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("balancesHint")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={yearHref(year - 1)} aria-label={t("prevYear")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
          <ChevronLeft className="size-4" />
        </Link>
        <span id="year" className="min-w-16 text-center font-medium tabular-nums">{format.number(year, { useGrouping: false })}</span>
        {year <= thisYear && (
          <Link href={yearHref(year + 1)} aria-label={t("nextYear")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
            <ChevronRight className="size-4" />
          </Link>
        )}
        <span className="ml-auto">
          <ExportLinks report="leave-balances" query={`year=${year}`} idPrefix="leave-balances" />
        </span>
      </div>
      {r.staff.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noStaff")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table id="balance-grid" className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="p-2 text-left font-medium">{t("staff")}</th>
                {r.types.map((ty) => (
                  <th key={ty.id} className="p-2 text-center font-medium">
                    {name(ty)}
                    <span className="block text-xs font-normal text-muted-foreground">{ty.daysPerYear === null ? t("noLimit") : t("quotaN", { n: ty.daysPerYear })}</span>
                  </th>
                ))}
                <th className="p-2 text-right font-medium">{t("totalTaken")}</th>
              </tr>
            </thead>
            <tbody>
              {r.staff.map((s) => (
                <tr key={s.id} data-staff={s.id} className="border-b last:border-0">
                  <td className="p-2">
                    <Link href={`/admin/leave/requests?status=ALL&staff=${s.id}&year=${year}`} className="font-medium hover:underline">
                      {name(s)}
                    </Link>
                    <p className="text-xs text-muted-foreground">{s.designation}</p>
                  </td>
                  {s.balances.map((b) => (
                    <td key={b.typeId} className={cn("p-2 text-center tabular-nums", b.quota !== null && b.taken > b.quota && "font-semibold text-red-700 dark:text-red-400")}>
                      {b.quota === null ? num(b.taken) : `${num(b.taken)} / ${num(b.quota)}`}
                      {b.waiting > 0 && <span className="block text-xs text-amber-700 dark:text-amber-400">{t("waitingN", { n: b.waiting })}</span>}
                    </td>
                  ))}
                  <td className="p-2 text-right font-medium tabular-nums">{num(s.taken)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("balancesLegend")}</p>
    </div>
  );
}
