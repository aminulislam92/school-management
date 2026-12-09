// /admin/finance/accounts — where the school's money is (T21.2): each cash / bank / mobile account
// with its balance now (opening + fees in − expenses out ± transfers), the methods it takes, and
// money in no account; adding and changing accounts (finance.setup), transfers between them
// (expense.manage), voiding a wrong transfer (finance.setup). Seeing it: report.finance.
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Banknote, Landmark, Smartphone, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { accountBalances, ensureAccounts, recentTransfers } from "@/server/finance/accounts";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { AccountForm, TransferForm, VoidTransfer } from "./accounts-forms";

const ICON = { CASH: Banknote, BANK: Landmark, MOBILE: Smartphone } as const;

export default async function FinanceAccountsPage() {
  const t = await getTranslations("financeAccounts");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Accounts />
      </Suspense>
    </div>
  );
}

async function Accounts() {
  const user = await requirePermission("report.finance");
  await connection(); // "today"
  const t = await getTranslations("financeAccounts");
  const tm = await getTranslations("receipt.methods");
  const format = await getFormatter();
  const { school, sdb } = await getSchoolDb();
  const today = toDhakaYmd(new Date());
  await ensureAccounts(sdb, school.id, today);
  const [{ accounts, unassigned }, transfers] = await Promise.all([accountBalances(sdb, today), recentTransfers(sdb)]);
  const setup = can(user.roles, "finance.setup");
  const move = can(user.roles, "expense.manage");
  const money = (m: string) => `${Number(m) < 0 ? "−" : ""}৳${format.number(Math.abs(Number(m)), { maximumFractionDigits: 2 })}`;
  const day = (ymd: string) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const total = fromPaisa(accounts.filter((a) => a.isActive).reduce((s, a) => s + toPaisa(a.balance), 0));
  const active = accounts.filter((a) => a.isActive).map((a) => ({ id: a.id, label: a.accountLast4 ? `${a.name} (••${a.accountLast4})` : a.name }));

  return (
    <div className="max-w-6xl space-y-6">
      <p className="text-lg font-semibold tabular-nums" id="accounts-total">{t("total", { amount: money(total) })}</p>
      {unassigned.length > 0 && (
        <p role="status" id="accounts-unassigned" className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />{t("unassigned", { methods: unassigned.map((m) => tm(m)).join(", ") })}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {accounts.map((a) => {
          const Icon = ICON[a.kind];
          return (
            <Card key={a.id} id={`account-${a.id}`} className={a.isActive ? undefined : "opacity-60"}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base"><Icon className="size-4" />{a.name}{!a.isActive && <Badge variant="secondary">{t("off")}</Badge>}</CardTitle>
                <p className="text-sm text-muted-foreground">
                  {t(`kinds.${a.kind}`)}{a.bankName && ` · ${a.bankName}`}{a.branch && `, ${a.branch}`}{a.accountLast4 && <span className="font-mono"> · ••••{a.accountLast4}</span>}
                </p>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className={`text-2xl font-bold tabular-nums ${Number(a.balance) < 0 ? "text-destructive" : ""}`} data-balance={a.balance}>{money(a.balance)}</p>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
                  <dt>{t("parts.opening", { date: day(a.openingDate) })}</dt><dd className="text-right">{money(a.opening)}</dd>
                  <dt>{t("parts.feesIn")}</dt><dd className="text-right">+{money(a.feesIn)}</dd>
                  <dt>{t("parts.incomeIn")}</dt><dd className="text-right">+{money(a.incomeIn)}</dd>
                  <dt>{t("parts.expensesOut")}</dt><dd className="text-right">−{money(a.expensesOut)}</dd>
                  <dt>{t("parts.transfers")}</dt><dd className="text-right">+{money(a.transfersIn)} / −{money(a.transfersOut)}</dd>
                </dl>
                <div className="flex flex-wrap gap-1">
                  {a.methods.length === 0 ? <span className="text-xs text-muted-foreground">{t("noMethods")}</span> : a.methods.map((m) => <Badge key={m} variant="outline">{tm(m)}</Badge>)}
                </div>
                {setup && (
                  <AccountForm today={today} initial={{ id: a.id, last4: a.accountLast4, kind: a.kind, name: a.name, bankName: a.bankName ?? "", branch: a.branch ?? "", accountNo: "", openingBalance: a.openingBalance, openingDate: a.openingDate, methods: a.methods, isActive: a.isActive }} />
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      {setup && <AccountForm today={today} initial={{ id: null, last4: null, kind: "BANK", name: "", bankName: "", branch: "", accountNo: "", openingBalance: "0", openingDate: today, methods: [], isActive: true }} />}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">{t("transfersTitle")}</h2>
          {transfers.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noTransfers")}</p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table id="transfers-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("fields.date")}</TableHead>
                    <TableHead>{t("fields.from")} → {t("fields.to")}</TableHead>
                    <TableHead className="text-right">{t("fields.amount")}</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transfers.map((x) => (
                    <TableRow key={x.id} className={x.status === "VOID" ? "text-muted-foreground line-through" : undefined} data-status={x.status}>
                      <TableCell className="whitespace-nowrap text-sm">{day(x.date)}</TableCell>
                      <TableCell className="text-sm">{x.from} → {x.to}{x.note && <div className="text-xs text-muted-foreground no-underline">{x.note}</div>}{x.voidReason && <div className="text-xs">{x.voidReason}</div>}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(x.amount)}</TableCell>
                      <TableCell>{setup && x.status === "VALID" && <VoidTransfer id={x.id} />}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
        {move && active.length >= 2 && (
          <Card className="h-fit">
            <CardHeader><CardTitle className="text-base">{t("transferTitle")}</CardTitle></CardHeader>
            <CardContent><TransferForm accounts={active} today={today} /></CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
