// /admin/fees/discounts?show=inactive&q=রহিম&student=2026-0001 — student discounts (US-6.3).
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Search } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { addDiscountAction, setDiscountActiveAction } from "@/server/fees/fee-setup-actions";
import { DISCOUNT_SHOWS, listDiscounts, type DiscountShow } from "@/server/fees/discounts";
import { RowActionButton } from "../../../academic/_components/row-action-button";
import { DiscountForm } from "./discount-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function DiscountsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("discounts");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Discounts searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Discounts({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("fee.setup");
  const t = await getTranslations("discounts");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const sp = await searchParams;
  const show: DiscountShow = (DISCOUNT_SHOWS as readonly string[]).includes(one(sp.show)) ? (one(sp.show) as DiscountShow) : "active";
  const q = one(sp.q).trim().slice(0, 40);
  const { sdb } = await getSchoolDb();
  const [rows, feeTypes] = await Promise.all([
    listDiscounts(sdb, { show, q }),
    sdb.feeType.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } }),
  ]);
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const href = (s: DiscountShow) => `/admin/fees/discounts?${new URLSearchParams({ ...(s !== "active" ? { show: s } : {}), ...(q ? { q } : {}) })}`;
  const value = (r: (typeof rows)[number]) =>
    r.type === "PERCENT" ? (r.value === "100.00" ? t("fullFree") : `${format.number(Number(r.value))}%`) : `৳${format.number(Number(r.value), { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

  return (
    <div className="grid max-w-6xl gap-6 xl:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <nav aria-label={t("show")} className="flex gap-1 rounded-lg border p-0.5">
            {DISCOUNT_SHOWS.map((s) => (
              <Link key={s} href={href(s)} aria-current={s === show ? "page" : undefined} className={cn("rounded-md px-3 py-1 text-sm", s === show ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                {t(`shows.${s}`)}
              </Link>
            ))}
          </nav>
          <form role="search" action="/admin/fees/discounts" className="flex flex-1 gap-2">
            {show !== "active" && <input type="hidden" name="show" value={show} />}
            <Input key={q} name="q" type="search" defaultValue={q} placeholder={t("searchHint")} aria-label={t("search")} className="max-w-xs" />
            <Button type="submit" size="sm" variant="outline" className="h-8">
              <Search className="size-4" />
              {t("search")}
            </Button>
          </form>
        </div>
        {rows.length === 0 ? (
          <p id="list-empty" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("student")}</TableHead>
                  <TableHead>{t("feeType")}</TableHead>
                  <TableHead className="text-right">{t("value")}</TableHead>
                  <TableHead>{t("reason")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const s = r.enrollment.student;
                  const by = r.approvedBy.staff ? name({ nameBn: r.approvedBy.staff.nameBn ?? r.approvedBy.staff.nameEn, nameEn: r.approvedBy.staff.nameEn }) : (r.approvedBy.email ?? r.approvedBy.phone ?? "—");
                  return (
                    <TableRow key={r.id} data-discount={s.studentCode} className={r.isActive ? undefined : "text-muted-foreground"}>
                      <TableCell>
                        <Link href={`/admin/students/${s.id}`} className="font-medium hover:underline">
                          {name(s)}
                        </Link>
                        <span className="block text-xs text-muted-foreground">
                          <span className="font-mono">{s.studentCode}</span> · {name(r.enrollment.class)} {r.enrollment.section.name} · {t("roll", { n: r.enrollment.roll })}
                        </span>
                      </TableCell>
                      <TableCell>{r.feeType ? name(r.feeType) : <Badge variant="secondary">{t("allFees")}</Badge>}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{value(r)}</TableCell>
                      <TableCell className="max-w-56 text-sm">
                        {r.reason}
                        <span className="block text-xs text-muted-foreground">
                          {t("approved", { by, when: format.dateTime(r.createdAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" }) })}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        {r.isActive ? (
                          <RowActionButton key="off" action={setDiscountActiveAction} fields={{ id: r.id, active: "0" }} label={t("deactivate")} confirmLabel={t("deactivateConfirm")} />
                        ) : (
                          <RowActionButton key="on" action={setDiscountActiveAction} fields={{ id: r.id, active: "1" }} label={t("activate")} variant="outline" />
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
      <Card className="h-fit">
        <CardHeader>
          <CardTitle>{t("addTitle")}</CardTitle>
          <CardDescription>{t("addHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <DiscountForm
            action={addDiscountAction}
            feeTypes={feeTypes.map((f) => ({ id: f.id, name: name(f) }))}
            initial={{ studentCode: one(sp.student).slice(0, 20), feeTypeId: "", type: "PERCENT", value: "", reason: "" }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
