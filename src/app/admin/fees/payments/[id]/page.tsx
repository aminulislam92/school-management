// /admin/fees/payments/12 — one receipt (US-6.6): what was paid on which month, and the
// PDF in two sizes (A5 for an ordinary printer, 80 mm for a receipt printer).
// An admin can make a wrong receipt VOID here (US-6.7).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, FileText, HandCoins, Receipt } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { voidPaymentAction } from "@/server/fees/corrections-actions";
import { receiptData } from "@/server/fees/receipts";
import { amountInWords } from "@/server/services/amount-words";
import { VoidForm } from "./void-form";

type Params = Promise<{ id: string }>;

export default function ReceiptPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full max-w-3xl" />}>
      <ReceiptView params={params} />
    </Suspense>
  );
}

async function ReceiptView({ params }: { params: Params }) {
  const user = await requirePermission("fee.collect");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const data = await receiptData(sdb, id);
  if (!data) notFound();
  const t = await getTranslations("receipt");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const money = (m: string) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`;
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const { payment: p, student: s, lines } = data;
  const isVoid = p.status === "VOID";

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/admin/fees/payments" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <ArrowLeft className="size-4" />
          {t("backToList")}
        </Link>
        <div className="ml-auto flex flex-wrap gap-2">
          <a id="pdf-a4" href={`/api/pdf/receipt/${p.id}`} target="_blank" rel="noopener" className={buttonVariants({ size: "sm" })}>
            <FileText className="size-4" />
            {t("pdfA4")}
          </a>
          <a id="pdf-a5" href={`/api/pdf/receipt/${p.id}?size=a5`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })}>
            {t("pdfA5")}
          </a>
          <a id="pdf-thermal" href={`/api/pdf/receipt/${p.id}?size=thermal`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Receipt className="size-4" />
            {t("pdfThermal")}
          </a>
          <Link href={`/admin/fees/collect?e=${s.enrollmentId}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <HandCoins className="size-4" />
            {t("collectMore")}
          </Link>
        </div>
      </div>

      <Card id="receipt" className={isVoid ? "border-destructive/50" : undefined}>
        <CardHeader className="space-y-1">
          <p className="text-sm text-muted-foreground">{name(data.school)}</p>
          <h1 className="flex flex-wrap items-center gap-3 text-xl font-semibold">
            {t("title")}
            <span className="font-mono text-base" id="receipt-no">
              {p.receiptNo}
            </span>
            {isVoid && (
              <Badge variant="destructive" id="void-badge">
                {t("void")}
              </Badge>
            )}
          </h1>
          <p className="text-sm text-muted-foreground">
            {when(p.paidAt)} · {t("collectedBy")}: {name(p.collectedBy)}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {isVoid && (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              {t("voidReason")}: {p.voidReason}
              {p.voidedBy && p.voidedAt ? ` — ${name(p.voidedBy)}, ${when(p.voidedAt)}` : ""}
            </p>
          )}
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <div className="flex gap-2">
              <dt className="text-muted-foreground">{t("student")}:</dt>
              <dd>
                <Link href={`/admin/students/${s.id}`} className="font-medium hover:underline">
                  {name(s)}
                </Link>{" "}
                <span className="font-mono text-xs text-muted-foreground">{s.studentCode}</span>
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-muted-foreground">{t("session")}:</dt>
              <dd>
                {s.session} · {t("classLine", { class: name(s.class), section: s.section, roll: s.roll })}
                {s.group ? ` · ${name(s.group)}` : ""}
              </dd>
            </div>
            {s.guardian && (
              <div className="flex gap-2">
                <dt className="text-muted-foreground">{t("guardian")}:</dt>
                <dd>
                  {s.guardian.name} ({s.guardian.phone})
                </dd>
              </div>
            )}
            <div className="flex gap-2">
              <dt className="text-muted-foreground">{t("method")}:</dt>
              <dd>
                {t(`methods.${p.method}`)}
                {p.trxId && <span className="ml-2 font-mono text-xs">{p.trxId}</span>}
              </dd>
            </div>
          </dl>

          <div className="overflow-x-auto rounded-md border">
            <Table id="receipt-lines">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">{t("sl")}</TableHead>
                  <TableHead>{t("description")}</TableHead>
                  <TableHead className="text-right">{t("amount")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => (
                  <TableRow key={l.invoiceId}>
                    <TableCell>{format.number(i + 1)}</TableCell>
                    <TableCell>{l.title}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(l.amount)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="font-semibold">
                  <TableCell />
                  <TableCell>{t("total")}</TableCell>
                  <TableCell className={`text-right tabular-nums ${isVoid ? "line-through" : ""}`} id="receipt-total">
                    {money(p.amount)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <p className="text-sm">
            {t("inWords")}: <span className="font-medium" id="in-words">{amountInWords(p.amount, bn ? "bn" : "en")}</span>
          </p>
        </CardContent>
      </Card>
      {!isVoid && can(user.roles, "payment.void") && <VoidForm action={voidPaymentAction.bind(null, p.id)} />}
    </div>
  );
}
