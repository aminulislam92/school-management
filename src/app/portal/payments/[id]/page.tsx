// /portal/payments/12 — one receipt: what it paid, how, and the PDF (T5.16). Only one's own
// child's (and fees must be allowed); anything else is 404.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, FileDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { receiptData } from "@/server/fees/receipts";
import { requirePortal } from "@/server/portal/children";
import { portalOwnsPayment } from "@/server/portal/fees";

type Params = Promise<{ id: string }>;

export default function PortalPaymentPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full" />}>
      <Payment params={params} />
    </Suspense>
  );
}

async function Payment({ params }: { params: Params }) {
  const p = await requirePortal("fees");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0 || !(await portalOwnsPayment(p.sdb, p.user, id))) notFound();
  const r = await receiptData(p.sdb, id);
  if (!r) notFound();
  const t = await getTranslations("portalFees");
  const tr = await getTranslations("receipt");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const s = r.student;
  const valid = r.payment.status === "VALID";
  return (
    <div className="space-y-4" id="portal-receipt">
      <Link href="/portal/fees" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-xl font-semibold">{tr("title")} <span className="font-mono text-base">{r.payment.receiptNo}</span></h1>
        <p className="text-sm text-muted-foreground">{bn ? s.nameBn : s.nameEn} · {format.dateTime(r.payment.paidAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</p>
      </div>
      {!valid && <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive" id="receipt-void">{t("voidNote", { reason: r.payment.voidReason ?? "—" })}</p>}
      <Card>
        <CardContent className="pt-6">
          <ul className="divide-y text-sm">
            {r.lines.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 py-2"><span>{l.title}</span><span className="tabular-nums">{taka(l.amount)}</span></li>
            ))}
          </ul>
          <div className="mt-2 flex justify-between border-t pt-2 font-semibold"><span>{tr("total")}</span><span className="tabular-nums">{taka(r.payment.amount)}</span></div>
          <p className="mt-2 text-xs text-muted-foreground">{tr("method")}: {tr(`methods.${r.payment.method}`)}{r.payment.trxId ? ` · ${tr("trxId")} ${r.payment.trxId}` : ""}</p>
        </CardContent>
      </Card>
      <a href={`/portal/payments/${id}/pdf`} target="_blank" rel="noopener" className={buttonVariants({ className: "w-full" })} id="receipt-pdf">
        <FileDown className="size-4" />{t("pdf")}
      </a>
    </div>
  );
}
