// /admin/finance/reports — the finance reports (T21.6): cash / bank book of an account, income and
// expense by head, Receipts & Payments, grants, givers — for a period (default: this fiscal year so
// far), on screen and as Excel / PDF (the same table: src/server/finance/reports.ts). report.finance.
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Filter } from "lucide-react";
import { ExportLinks } from "@/components/export-links";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { ensureAccounts, listAccounts } from "@/server/finance/accounts";
import { fiscalRange, fiscalYearOf } from "@/server/finance/budget-rules";
import { FINANCE_REPORTS, parseReportQuery } from "@/server/finance/report-rules";
import { financeReport } from "@/server/finance/reports";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const box = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function FinanceReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("financeReports");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <Reports searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Reports({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("report.finance");
  await connection(); // today, this fiscal year
  const t = await getTranslations("financeReports");
  const format = await getFormatter();
  const { school, sdb } = await getSchoolDb();
  const today = toDhakaYmd(new Date());
  await ensureAccounts(sdb, school.id, today);
  const accounts = await listAccounts(sdb);
  const q = parseReportQuery(await searchParams, today, fiscalRange(fiscalYearOf(today)).first);
  const query = { ...q, account: q.kind === "book" ? (q.account ?? accounts[0]?.id ?? null) : q.account };
  const report = await financeReport(sdb, school, query);
  const qs = new URLSearchParams({ kind: query.kind, from: query.from, to: query.to, ...(query.kind === "book" && query.account ? { account: String(query.account) } : {}) }).toString();
  const cell = (v: unknown, number: boolean) => (v === null || v === undefined || v === "" ? "" : number && typeof v === "number" ? format.number(v, { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) : String(v));

  return (
    <div className="max-w-5xl space-y-4">
      <form action="/admin/finance/reports" className="flex flex-wrap items-end gap-2" id="report-filters">
        <div className="space-y-1">
          <label htmlFor="kind" className="block text-xs text-muted-foreground">{t("report")}</label>
          <select id="kind" name="kind" defaultValue={query.kind} className={box}>
            {FINANCE_REPORTS.map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="account" className="block text-xs text-muted-foreground">{t("account")}</label>
          <select id="account" name="account" defaultValue={query.account ?? ""} className={box}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="from" className="block text-xs text-muted-foreground">{t("from")}</label>
          <Input type="date" id="from" name="from" defaultValue={query.from} max={today} className="w-38" />
        </div>
        <div className="space-y-1">
          <label htmlFor="to" className="block text-xs text-muted-foreground">{t("to")}</label>
          <Input type="date" id="to" name="to" defaultValue={query.to} max={today} className="w-38" />
        </div>
        <Button type="submit" variant="outline"><Filter className="size-4" />{t("show")}</Button>
        <span className="ms-auto">{report && <ExportLinks report="finance" query={qs} idPrefix="finance" />}</span>
      </form>
      <p className="text-xs text-muted-foreground">{t("accountHint")}</p>

      {!report ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{t("nothing")}</p>
      ) : (
        <div className="space-y-2" id="finance-report" data-kind={query.kind}>
          <h2 className="text-lg font-semibold">{report.table.title}</h2>
          {report.table.subtitle?.slice(0, -1).map((line, i) => <p key={i} className="text-sm text-muted-foreground">{line}</p>)}
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>{report.table.columns.map((c, i) => <TableHead key={i} className={c.kind === "number" ? "text-right" : undefined}>{c.header}</TableHead>)}</TableRow>
              </TableHeader>
              <TableBody>
                {report.table.rows.map((r, i) => {
                  const strong = r.slice(1).every((v) => v === null || v === "") || (typeof r[0] === "string" && i === report.table.rows.length - 1);
                  return (
                    <TableRow key={i} className={strong ? "bg-muted/40 font-semibold" : undefined}>
                      {r.map((v, j) => <TableCell key={j} className={report.table.columns[j]?.kind === "number" ? "text-right tabular-nums" : "text-sm"}>{cell(v, report.table.columns[j]?.kind === "number")}</TableCell>)}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
