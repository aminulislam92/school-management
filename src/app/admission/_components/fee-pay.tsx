// Paying the application fee from the parent's copy (T6.10): online through the school's own
// SSLCommerz store, bKash merchant account or Sonali Payment Gateway (a plain form POST to /api/admission/pay/<token>,
// which sends the parent to the gateway), or in cash at the school's office. T10.3: the same for
// a chosen child's admission fee (`kind="admission"`: purpose=ADMISSION, its own words).
import { useTranslations } from "next-intl";
import { Building2, CreditCard, Landmark, Smartphone } from "lucide-react";
import type { GatewayMethod } from "@/server/admission/pay-schema";

export function FeePay({ token, appNo, amount, gateways, cash, instructions, kind = "application" }: { token: string; appNo: string; amount: string; gateways: GatewayMethod[]; cash: boolean; instructions: string | null; kind?: "application" | "admission" }) {
  const t = useTranslations(kind === "admission" ? "apply.admitPay" : "apply.pay");
  const purpose = kind === "admission" ? <input type="hidden" name="purpose" value="ADMISSION" /> : null;
  const button = "inline-flex h-12 items-center gap-2 px-6 text-lg font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2";
  return (
    <div className="space-y-4" id="fee-pay">
      {gateways.includes("BKASH_PGW") && (
        <div className="border-2 border-[#E2136E] p-4 sm:p-5" id="pay-bkash-box">
          <h3 className="flex items-center gap-2 text-lg font-bold"><Smartphone className="size-5 text-[#E2136E]" />{t("bkashTitle")}</h3>
          <p className="mt-1 text-sm text-[#2E3A46]">{t("bkashHint")}</p>
          <form action={`/api/admission/pay/${encodeURIComponent(token)}`} method="post" className="mt-4">
            <input type="hidden" name="via" value="BKASH_PGW" />
            {purpose}
            <button type="submit" className={`${button} bg-[#E2136E] hover:bg-[#B80F59] focus-visible:outline-[#E2136E]`} id="pay-bkash">{t("payBkash", { amount })}</button>
          </form>
        </div>
      )}
      {gateways.includes("SSLCOMMERZ") && (
        <div className="border-2 border-[var(--site-main)] p-4 sm:p-5" id="pay-online-box">
          <h3 className="flex items-center gap-2 text-lg font-bold"><CreditCard className="size-5 text-[var(--site-main)]" />{t("onlineTitle")}</h3>
          <p className="mt-1 text-sm text-[#2E3A46]">{t("onlineHint")}</p>
          <form action={`/api/admission/pay/${encodeURIComponent(token)}`} method="post" className="mt-4">
            <input type="hidden" name="via" value="SSLCOMMERZ" />
            {purpose}
            <button type="submit" className={`${button} bg-[var(--site-main)] hover:bg-[var(--site-deep)] focus-visible:outline-[var(--site-main)]`} id="pay-online">{t("payOnline", { amount })}</button>
          </form>
        </div>
      )}
      {gateways.includes("SPG") && (
        <div className="border-2 border-[#0B6B3A] p-4 sm:p-5" id="pay-spg-box">
          <h3 className="flex items-center gap-2 text-lg font-bold"><Landmark className="size-5 text-[#0B6B3A]" />{t("spgTitle")}</h3>
          <p className="mt-1 text-sm text-[#2E3A46]">{t("spgHint")}</p>
          <form action={`/api/admission/pay/${encodeURIComponent(token)}`} method="post" className="mt-4">
            <input type="hidden" name="via" value="SPG" />
            {purpose}
            <button type="submit" className={`${button} bg-[#0B6B3A] hover:bg-[#08522C] focus-visible:outline-[#0B6B3A]`} id="pay-spg">{t("paySpg", { amount })}</button>
          </form>
        </div>
      )}
      {cash && (
        <div className="border border-[#AEB7C0] p-4 sm:p-5" id="pay-cash-box">
          <h3 className="flex items-center gap-2 text-lg font-bold"><Building2 className="size-5 text-[var(--site-main)]" />{t("cashTitle")}</h3>
          <p className="mt-1 text-sm text-[#2E3A46]">{t("cashHint", { amount, appNo })}</p>
          {instructions && <p className="mt-2 whitespace-pre-line text-sm text-[#2E3A46]" id="pay-instructions">{instructions}</p>}
        </div>
      )}
      {/* nothing switched on (only before the school saves its settings with a gateway half-filled): say so */}
      {!cash && gateways.length === 0 && <p className="text-sm text-[#2E3A46]" id="pay-none">{t("noWay")}</p>}
    </div>
  );
}
