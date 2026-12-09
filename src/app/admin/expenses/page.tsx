// /admin/expenses?month=2026-11 — expenses and the monthly income / expense (ADMIN / ACCOUNTANT,
// US-6.9). Income is the fee money taken that month (valid receipts). A wrong expense is voided
// with a reason, never deleted.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, FileSpreadsheet } from "lucide-react";
import { cn } from "cn";
import { ExportLinks } from "@/components/export-links";
import { PrintButton } from "@/components/print-button";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { addExpenseAction, voidExpenseAction } from "@/server/expenses/expense-actions";
import { activeHeads, ensureHeads } from "@/server/finance/heads";
import { activeAccounts } from "@/server/finance/accounts";
import { headName } from "@/server/finance/heads-schema";
import { can } from "@/server/auth/permissions";
import { approvalLimit, incomeExpense, monthExpenses, pendingExpenses } from "@/server/expenses/expenses";
import { openGrants } from "@/server/finance/income";
import { signedFileUrl } from "@/server/storage/signed-url";
import { DecideExpense, VoucherButton } from "./expense-approval";
import { addMonthsYm, isYm } from "@/server/services/attendance";
import { ExpenseForm } from "./expense-form";
import { VoidExpense } from "./void-expense";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const PRINT_CSS = `@media print {
  @page { size: A4 portrait; margin: 12mm; }
  body * { visibility: hidden !important; transition: none !important; }
  #report, #report * { visibility: visible !important; }
  #report { position: absolute; left: 0; top: 0; width: 100%; }
  #report table { font-size: 10px; }
  #report .overflow-x-auto { overflow: visible !important; }
}`;

export default async function ExpensesPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("expenses");
  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Expenses searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Expenses({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("expense.manage");
  await connection(); // "this month"
  const t = await getTranslations("expenses");
  const tm = await getTranslations("receipt.methods");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  // −৳৫৫০ for a deficit, not ৳-৫৫০
  const money = (m: string) => `${Number(m) < 0 ? "−" : ""}৳${format.number(Math.abs(Number(m)), { maximumFractionDigits: 2 })}`;
  const today = toDhakaYmd(new Date());
  const thisMonth = today.slice(0, 7);
  const sp = await searchParams;
  const month = isYm(one(sp.month)) && one(sp.month) <= thisMonth ? one(sp.month) : thisMonth;
  const monthName = (ym: string) => format.dateTime(new Date(`${ym}-01T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });
  const { school, sdb } = await getSchoolDb();
  await ensureHeads(sdb, school.id); // T21.1: the first time, the default heads (and older categories)
  const approver = can(user.roles, "finance.approve");
  const [list, year, heads, accounts, grants, waiting, limit] = await Promise.all([
    monthExpenses(sdb, month), incomeExpense(sdb, month), activeHeads(sdb, "EXPENSE"), activeAccounts(sdb), openGrants(sdb),
    approver ? pendingExpenses(sdb) : Promise.resolve([]), approvalLimit(sdb),
  ]);
  const now = year.months[year.months.length - 1];
  const headChoices = heads.map((h) => ({ value: h.nameBn, label: headName(h, bn) }));
  const balanceTone = (m: string) => (Number(m) < 0 ? "text-destructive" : Number(m) > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground");

  return (
    <div className="max-w-6xl space-y-4">
      <style>{PRINT_CSS}</style>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/admin/expenses?month=${addMonthsYm(month, -1)}`} className={buttonVariants({ variant: "outline", size: "icon-sm" })} aria-label={t("prev")}>
          <ChevronLeft className="size-4" />
        </Link>
        <form action="/admin/expenses" className="flex gap-2" id="month-form">
          <Input key={month} type="month" name="month" defaultValue={month} max={thisMonth} aria-label={t("month")} className="w-40" />
          <Button type="submit" variant="outline" size="sm" className="h-8">
            {t("show")}
          </Button>
        </form>
        {month < thisMonth && (
          <Link href={`/admin/expenses?month=${addMonthsYm(month, 1)}`} className={buttonVariants({ variant: "outline", size: "icon-sm" })} aria-label={t("next")}>
            <ChevronRight className="size-4" />
          </Link>
        )}
        <div className="ml-auto flex gap-2">
          <PrintButton label={t("print")} />
          <a id="excel" href={`/api/export/expenses?month=${month}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <FileSpreadsheet className="size-4" />
            Excel
          </a>
          <ExportLinks report="expenses" query={`month=${month}`} idPrefix="expenses" excel={false} />
        </div>
      </div>

      {waiting.length > 0 && (
        <Card id="pending" className="border-amber-300 print:hidden dark:border-amber-800">
          <CardHeader className="pb-2"><CardTitle className="text-base">{t("approval.waitingTitle", { n: waiting.length })}</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y">
              {waiting.map((w) => (
                <li key={w.id} className="flex flex-wrap items-start justify-between gap-3 py-2" data-pending={w.id}>
                  <div className="min-w-0 text-sm">
                    <div><b>{w.category}</b> · <span className="tabular-nums">{money(w.amount)}</span> · {format.dateTime(new Date(`${w.date}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" })}</div>
                    <div className="text-xs text-muted-foreground">{[w.description, w.grant?.title, w.account?.name, tm(w.method), w.voucherNo && `#${w.voucherNo}`, name(w.createdBy)].filter(Boolean).join(" · ")}</div>
                    <VoucherButton expenseId={w.id} url={signedFileUrl(w.voucherKey)} />
                  </div>
                  <DecideExpense id={w.id} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div id="report" className="min-w-0 space-y-4">
          <div>
            <p className="text-sm text-muted-foreground">{name(school)}</p>
            <h2 className="text-lg font-semibold">{t("monthTitle", { month: monthName(month) })}</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["income", t("income"), now.income, ""],
              ["expense", t("expense"), list.total, ""],
              ["balance", t("balance"), now.balance, balanceTone(now.balance)],
            ].map(([id, label, value, tone]) => (
              <div key={id} id={`tile-${id}`} className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className={cn("text-xl font-semibold tabular-nums", tone)}>{money(value)}</p>
              </div>
            ))}
          </div>

          {list.byCategory.length > 0 && (
            <div className="overflow-x-auto rounded-md border">
              <Table id="by-category">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("category")}</TableHead>
                    <TableHead className="text-right">{t("amount")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.byCategory.map((c) => (
                    <TableRow key={c.category}>
                      <TableCell>{c.category}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(c.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          <h3 className="text-sm font-medium">{t("entries", { n: list.count })}</h3>
          {list.rows.length === 0 ? (
            <p id="no-expenses" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("none")}</p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table id="expenses">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("date")}</TableHead>
                    <TableHead>{t("category")}</TableHead>
                    <TableHead>{t("method")}</TableHead>
                    <TableHead>{t("by")}</TableHead>
                    <TableHead className="text-right">{t("amount")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.rows.map((e) => {
                    const isVoid = e.status === "VOID";
                    return (
                      <TableRow key={e.id} data-expense={e.id} className={isVoid ? "text-muted-foreground" : undefined}>
                        <TableCell className="text-sm whitespace-nowrap">{format.dateTime(new Date(`${e.date}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" })}</TableCell>
                        <TableCell className="whitespace-normal">
                          <span className={cn("font-medium", isVoid && "line-through")}>{e.category}</span>
                          {isVoid && <Badge variant="destructive" className="ml-2">{t("voided")}</Badge>}
                          {!isVoid && e.approval === "PENDING" && <Badge className="ml-2 bg-amber-500 text-white" data-approval="PENDING">{t("approval.pending")}</Badge>}
                          {!isVoid && e.approval === "REJECTED" && <Badge variant="outline" className="ml-2 text-destructive" data-approval="REJECTED">{t("approval.rejected")}</Badge>}
                          {(e.grant || e.account || e.resolutionNo) && <div className="text-xs text-muted-foreground">{[e.grant?.title, e.account?.name, e.resolutionNo && t("approval.resolution", { no: e.resolutionNo })].filter(Boolean).join(" · ")}</div>}
                          {e.approval === "REJECTED" && e.rejectReason && <div className="text-xs text-destructive">{t("approval.rejectedBecause", { reason: e.rejectReason })}</div>}
                          {e.description && <div className="text-xs text-muted-foreground">{e.description}</div>}
                          {isVoid && <div className="text-xs text-destructive">{t("voidedBecause", { reason: e.voidReason ?? "", by: e.voidedBy ? name(e.voidedBy) : "" })}</div>}
                        </TableCell>
                        <TableCell className="text-sm">
                          {tm(e.method)}
                          {e.voucherNo && <div className="font-mono text-xs text-muted-foreground">#{e.voucherNo}</div>}
                          {!isVoid && <VoucherButton expenseId={e.id} url={signedFileUrl(e.voucherKey)} />}
                        </TableCell>
                        <TableCell className="text-sm">{name(e.createdBy)}</TableCell>
                        <TableCell className="text-right">
                          <span className={cn("tabular-nums", isVoid ? "line-through" : "font-medium")}>{money(e.amount)}</span>
                          {!isVoid && <VoidExpense id={e.id} action={voidExpenseAction} />}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          <h3 className="text-sm font-medium">{t("yearTitle")}</h3>
          <div className="overflow-x-auto rounded-md border">
            <Table id="year">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("month")}</TableHead>
                  <TableHead className="text-right">{t("income")}</TableHead>
                  <TableHead className="text-right">{t("expense")}</TableHead>
                  <TableHead className="text-right">{t("balance")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {year.months.map((m) => (
                  <TableRow key={m.ym} className={m.ym === month ? "bg-muted/50 font-medium" : undefined}>
                    <TableCell>
                      <Link href={`/admin/expenses?month=${m.ym}`} className="hover:underline">{monthName(m.ym)}</Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(m.income)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(m.expense)}</TableCell>
                    <TableCell className={cn("text-right tabular-nums", balanceTone(m.balance))}>{money(m.balance)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="font-semibold">
                  <TableCell>{t("total")}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(year.income)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(year.expense)}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", balanceTone(year.balance))} id="year-balance">{money(year.balance)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <p className="text-xs text-muted-foreground print:hidden">{t("incomeNote")}</p>
        </div>

        <Card className="h-fit print:hidden">
          <CardHeader>
            <CardTitle className="text-base">{t("addTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ExpenseForm
              action={addExpenseAction}
              today={today}
              heads={headChoices}
              accounts={accounts.map((a) => ({ id: a.id, label: a.accountLast4 ? `${a.name} (••${a.accountLast4})` : a.name }))}
              canSetUp={can(user.roles, "finance.setup")}
              grants={grants.map((g) => ({ id: g.id, label: g.title }))}
              limit={approver ? null : limit}
              initial={{ date: month === thisMonth ? today : `${month}-01`, category: "", description: "", amount: "", method: "CASH", voucherNo: "" }}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
