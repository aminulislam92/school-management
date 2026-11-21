// Paying fees online from the portal (a guardian): an amount (what is owed, or less) and a button
// per gateway the school switched on. A plain form POST to /api/fees/pay, which sends them to the
// gateway's page; they come back to /portal/fees?pay=<result>.
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2, CreditCard, Landmark, Smartphone, XCircle } from "lucide-react";
import type { GatewayMethod } from "@/server/admission/pay-schema";

export function PayOnline({ enrollmentId, due, gateways, taka }: { enrollmentId: number; due: string; gateways: GatewayMethod[]; taka: string }) {
  const t = useTranslations("portalFees.online");
  return (
    <form action="/api/fees/pay" method="post" className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3" data-pay={enrollmentId}>
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm">
          <span className="block font-medium">{t("amount")}</span>
          <input name="amount" defaultValue={due} inputMode="decimal" required className="h-10 w-36 rounded-md border bg-background px-3 text-base tabular-nums" aria-describedby={`due-${enrollmentId}`} />
        </label>
        <p className="pb-2 text-xs text-muted-foreground" id={`due-${enrollmentId}`}>{t("dueNow", { amount: taka })}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {gateways.includes("BKASH_PGW") && (
          <button type="submit" name="via" value="BKASH_PGW" className="inline-flex h-11 items-center gap-2 rounded-md bg-[#E2136E] px-4 font-semibold text-white hover:bg-[#B80F59]" data-via="bkash">
            <Smartphone className="size-4" />{t("bkash")}
          </button>
        )}
        {gateways.includes("SSLCOMMERZ") && (
          <button type="submit" name="via" value="SSLCOMMERZ" className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90" data-via="ssl">
            <CreditCard className="size-4" />{t("ssl")}
          </button>
        )}
        {gateways.includes("SPG") && (
          <button type="submit" name="via" value="SPG" className="inline-flex h-11 items-center gap-2 rounded-md bg-[#0B6B3A] px-4 font-semibold text-white hover:bg-[#08522C]" data-via="spg">
            <Landmark className="size-4" />{t("spg")}
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
      {gateways.includes("SPG") && <p className="text-xs text-muted-foreground">{t("spgCharge")}</p>}
    </form>
  );
}

const GOOD = new Set(["done"]);

/** The message after coming back from the gateway (or a refused start). */
export function PayResult({ pay, receipt }: { pay: string; receipt: number | null }) {
  const t = useTranslations("portalFees.online.result");
  const known = ["done", "noReceipt", "cancel", "fail", "unconfirmed", "nothingDue", "amount", "small", "tooMuch", "tries", "off", "gateway", "readOnly", "notGuardian"];
  const key = known.includes(pay) ? pay : "fail";
  const good = GOOD.has(key) || key === "noReceipt";
  return (
    <div role="status" className={`flex items-start gap-2 rounded-md border p-3 text-sm ${good ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100" : "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100"}`} id="pay-result" data-result={key}>
      {good ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
      <div>
        <p>{t(key)}</p>
        {key === "done" && receipt && <Link href={`/portal/payments/${receipt}`} className="font-medium underline">{t("seeReceipt")}</Link>}
      </div>
    </div>
  );
}
