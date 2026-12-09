// /admin/finance/income — money besides fees (T21.3): a month's entries (head, from whom, amount,
// account or grant, the receipt to print, void) and the form. expense.manage (ADMIN, ACCOUNTANT);
// the money module. Grants: /admin/finance/grants.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, HandCoins, Printer } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { activeAccounts } from "@/server/finance/accounts";
import { activeHeads, ensureHeads } from "@/server/finance/heads";
import { headName } from "@/server/finance/heads-schema";
import { monthIncome, openGrants } from "@/server/finance/income";
import { addMonthsYm, isYm } from "@/server/services/attendance";
import { IncomeForm, VoidIncome } from "./income-forms";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function FinanceIncomePage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("financeIncome");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <Link href="/admin/finance/grants" className={buttonVariants({ variant: "outline", size: "sm" })} id="to-grants"><HandCoins className="size-4" />{t("grantsLink")}</Link>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Income searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Income({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("expense.manage");
  await connection(); // "this month"
  const t = await getTranslations("financeIncome");
  const tm = await getTranslations("receipt.methods");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const today = toDhakaYmd(new Date());
  const thisMonth = today.slice(0, 7);
  const asked = one((await searchParams).month);
  const month = isYm(asked) && asked <= thisMonth ? asked : thisMonth;
  const { school, sdb } = await getSchoolDb();
  await ensureHeads(sdb, school.id);
  const [list, heads, accounts, grants] = await Promise.all([monthIncome(sdb, month), activeHeads(sdb, "INCOME"), activeAccounts(sdb), openGrants(sdb)]);
  const money = (m: string) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`;
  const day = (ymd: string) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
  const monthName = format.dateTime(new Date(`${month}-01T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="grid max-w-6xl gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Link href={`/admin/finance/income?month=${addMonthsYm(month, -1)}`} className={buttonVariants({ variant: "outline", size: "icon-sm" })} aria-label={t("prev")}><ChevronLeft className="size-4" /></Link>
          <span className="font-medium">{monthName}</span>
          {month < thisMonth && <Link href={`/admin/finance/income?month=${addMonthsYm(month, 1)}`} className={buttonVariants({ variant: "outline", size: "icon-sm" })} aria-label={t("next")}><ChevronRight className="size-4" /></Link>}
          <span className="ms-auto font-semibold tabular-nums" id="income-total">{t("total", { amount: money(list.total) })}</span>
        </div>
        {list.rows.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{t("none")}</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table id="income-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("fields.date")}</TableHead>
                  <TableHead>{t("receiptNo")}</TableHead>
                  <TableHead>{t("fields.head")}</TableHead>
                  <TableHead>{t("fields.fromName")}</TableHead>
                  <TableHead className="text-right">{t("fields.amount")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.rows.map((r) => (
                  <TableRow key={r.id} className={r.status === "VOID" ? "text-muted-foreground" : undefined} data-status={r.status}>
                    <TableCell className="whitespace-nowrap text-sm">{day(r.date)}</TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-xs">
                      <a href={`/api/pdf/income-receipt/${r.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline"><Printer className="size-3" />{r.receiptNo}</a>
                    </TableCell>
                    <TableCell className="text-sm">
                      <span className={r.status === "VOID" ? "line-through" : undefined}>{headName(r.head, bn)}</span>
                      {(r.grant || r.account) && <div className="text-xs text-muted-foreground">{[r.grant?.title, r.account?.name].filter(Boolean).join(" · ")}</div>}
                    </TableCell>
                    <TableCell className="text-sm">{r.fromName}{r.note && <div className="text-xs text-muted-foreground">{r.note}</div>}{r.voidReason && <div className="text-xs text-destructive">{r.voidReason}</div>}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">
                      <span className={r.status === "VOID" ? "line-through" : undefined}>{money(r.amount)}</span>
                      <div className="text-xs text-muted-foreground">{tm(r.method)}</div>
                    </TableCell>
                    <TableCell>{r.status === "VALID" && <VoidIncome id={r.id} />}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
      <Card className="h-fit">
        <CardHeader><CardTitle className="text-base">{t("addTitle")}</CardTitle></CardHeader>
        <CardContent>
          <IncomeForm
            today={today}
            canSetUp={can(user.roles, "finance.setup")}
            heads={heads.map((h) => ({ id: h.id, label: headName(h, bn) }))}
            accounts={accounts.map((a) => ({ id: a.id, label: a.accountLast4 ? `${a.name} (••${a.accountLast4})` : a.name }))}
            grants={grants.map((g) => ({ id: g.id, label: g.title }))}
            initial={{ date: month === thisMonth ? today : `${month}-01`, headId: "", amount: "", method: "CASH", accountId: "", grantId: "", fromName: "", fromPhone: "", fromAddress: "", note: "" }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
