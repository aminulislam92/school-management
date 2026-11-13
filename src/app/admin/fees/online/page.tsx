// /admin/fees/online — guardians' online fee payments (ACCOUNTANT / ADMIN): every try at the
// school's SSLCommerz store or bKash merchant account, newest first. A paid one has its receipt;
// "paid, no receipt" means the money came but no longer fitted the invoices (the office took the
// same months meanwhile): take it on the fee collection page with the gateway's transaction id.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { listFeeOnlinePayments } from "@/server/fees/online";

export default async function OnlineFeesPage() {
  const t = await getTranslations("feeOnline");
  return (
    <div className="max-w-6xl space-y-4">
      <Link href="/admin/fees/collect" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <List />
      </Suspense>
    </div>
  );
}

const STATUS: Record<string, "default" | "secondary" | "destructive" | "outline"> = { VERIFIED: "default", PENDING: "secondary", FAILED: "outline", REJECTED: "outline" };

async function List() {
  await requirePermission("fee.collect");
  await connection();
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("feeOnline");
  const tm = await getTranslations("receipt.methods");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const rows = await listFeeOnlinePayments(sdb);
  const problems = rows.filter((r) => r.problem);
  if (rows.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="online-none">{t("none")}</p>;
  return (
    <div className="space-y-4">
      {problems.length > 0 && <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100" id="online-problems">{t("problems", { n: problems.length })}</p>}
      <div className="overflow-x-auto rounded-md border">
        <Table id="online-list">
          <TableHeader>
            <TableRow>
              <TableHead>{t("cols.when")}</TableHead>
              <TableHead>{t("cols.student")}</TableHead>
              <TableHead>{t("cols.method")}</TableHead>
              <TableHead className="text-right">{t("cols.amount")}</TableHead>
              <TableHead>{t("cols.status")}</TableHead>
              <TableHead>{t("cols.receipt")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} data-online={r.id} className={r.problem ? "bg-amber-50 dark:bg-amber-950/40" : undefined}>
                <TableCell className="whitespace-nowrap text-xs">{format.dateTime(r.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</TableCell>
                <TableCell className="text-sm">
                  {r.enrollment ? (
                    <Link href={`/admin/fees/collect?q=${encodeURIComponent(r.enrollment.student.studentCode)}`} className="hover:underline">
                      {bn ? r.enrollment.student.nameBn || r.enrollment.student.nameEn : r.enrollment.student.nameEn}
                      <span className="block font-mono text-xs text-muted-foreground">{r.enrollment.student.studentCode} · {bn ? r.enrollment.class.nameBn : r.enrollment.class.nameEn}-{r.enrollment.section.name}</span>
                    </Link>
                  ) : "—"}
                </TableCell>
                <TableCell className="text-sm">{tm(r.method)}{r.trxId && <span className="block font-mono text-xs text-muted-foreground">{r.trxId}</span>}</TableCell>
                <TableCell className="text-right tabular-nums">{format.number(Number(r.amount), { style: "currency", currency: "BDT" })}</TableCell>
                <TableCell><Badge variant={r.problem ? "destructive" : STATUS[r.status]}>{r.problem ? t("noReceipt") : t(`statuses.${r.status}`)}</Badge></TableCell>
                <TableCell className="text-sm">
                  {r.payment ? <Link href={`/admin/fees/payments/${r.payment.id}`} className="font-mono text-xs hover:underline">{r.payment.receiptNo}</Link> : <span className="font-mono text-xs text-muted-foreground">{r.tranId}</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
