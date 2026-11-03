// /admin/fees/payments?day=2026-11-03&q=R-2026-00012 — the receipts (US-6.6): one day's
// (today by default), or found by receipt number / Student ID on any day.
// Full fee reports (date range, per collector, dues) come in T3.15.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isYmd, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { listReceipts } from "@/server/fees/receipts";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function PaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("receiptList");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Receipts searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Receipts({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("fee.collect");
  await connection(); // "today"
  const t = await getTranslations("receiptList");
  const tm = await getTranslations("receipt.methods");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const money = (m: string) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`;
  const today = toDhakaYmd(new Date());
  const sp = await searchParams;
  const day = isYmd(one(sp.day)) && one(sp.day) <= today ? one(sp.day) : today;
  const q = one(sp.q).trim().slice(0, 30);
  const { sdb } = await getSchoolDb();
  const list = await listReceipts(sdb, { day, q });

  return (
    <div className="max-w-6xl space-y-4">
      <form action="/admin/fees/payments" className="flex flex-wrap items-end gap-2" id="receipt-filter">
        <div className="space-y-1">
          <label htmlFor="r-day" className="text-xs text-muted-foreground">
            {t("day")}
          </label>
          <Input key={day} id="r-day" type="date" name="day" defaultValue={day} max={today} className="w-40" />
        </div>
        <Input key={q} name="q" type="search" defaultValue={q} placeholder={t("searchHint")} aria-label={t("search")} className="max-w-xs" />
        <Button type="submit" variant="outline">
          <Search className="size-4" />
          {t("show")}
        </Button>
      </form>
      <p className="text-sm" id="receipt-summary">
        {q ? t("found", { q }) : t("ofDay", { day: format.dateTime(new Date(`${day}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) })}{" "}
        <span className="font-medium">{t("summary", { n: list.count, total: money(list.total) })}</span>
      </p>
      {list.rows.length === 0 ? (
        <p id="receipts-empty" className="rounded-md border p-6 text-center text-sm text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="receipts">
            <TableHeader>
              <TableRow>
                <TableHead>{t("receiptNo")}</TableHead>
                <TableHead>{t("time")}</TableHead>
                <TableHead>{t("student")}</TableHead>
                <TableHead>{t("method")}</TableHead>
                <TableHead>{t("collectedBy")}</TableHead>
                <TableHead className="text-right">{t("amount")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.rows.map((r) => (
                <TableRow key={r.id} data-receipt={r.receiptNo} className={r.status === "VOID" ? "text-muted-foreground" : undefined}>
                  <TableCell>
                    <Link href={`/admin/fees/payments/${r.id}`} className="font-mono text-xs font-medium hover:underline">
                      {r.receiptNo}
                    </Link>
                    {r.status === "VOID" && (
                      <Badge variant="destructive" className="ml-2">
                        {t("void")}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm whitespace-nowrap">
                    {format.dateTime(r.paidAt, { ...(q ? { day: "numeric", month: "short" } : {}), hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" })}
                  </TableCell>
                  <TableCell>
                    <span className="font-medium">{name(r.enrollment.student)}</span>{" "}
                    <span className="font-mono text-xs text-muted-foreground">{r.enrollment.student.studentCode}</span>
                    <div className="text-xs text-muted-foreground">
                      {name(r.enrollment.class)} ({r.enrollment.section.name}) · {t("roll", { roll: r.enrollment.roll })}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {tm(r.method)}
                    {r.trxId && <div className="font-mono text-xs text-muted-foreground">{r.trxId}</div>}
                  </TableCell>
                  <TableCell className="text-sm">{name(r.collectedBy)}</TableCell>
                  <TableCell className={`text-right tabular-nums ${r.status === "VOID" ? "line-through" : "font-medium"}`}>{money(r.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {list.more && <p className="border-t p-2 text-center text-xs text-muted-foreground">{t("more")}</p>}
        </div>
      )}
    </div>
  );
}
