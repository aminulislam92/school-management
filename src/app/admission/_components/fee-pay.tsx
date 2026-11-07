"use client";

// Paying the application fee from the parent's copy (T6.10): online through the school's
// SSLCommerz store (a plain form POST to /api/admission/pay/<token>, which sends the parent to
// the gateway), or Send Money to one of the school's wallets and then the TrxID here.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CreditCard, Send, Smartphone } from "lucide-react";
import type { PayState } from "@/server/admission/pay-actions";
import { field, label } from "./site-form";

export type Wallet = { method: string; number: string; kind: string };

export function FeePay({ token, appNo, amount, wallets, gateway, instructions, action }: {
  token: string; appNo: string; amount: string; wallets: Wallet[]; gateway: boolean; instructions: string | null;
  action: (prev: PayState, f: FormData) => Promise<PayState>;
}) {
  const t = useTranslations("apply.pay");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? {};
  const err = (k: string) => state.errors?.[k] && <p className="mt-1 text-sm text-[#B42318]" role="alert" data-error={k}>{t(`errors.${state.errors[k]}`)}</p>;

  return (
    <div className="space-y-6" id="fee-pay">
      {gateway && (
        <div className="border-2 border-[var(--site-main)] p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-lg font-bold"><CreditCard className="size-5 text-[var(--site-main)]" />{t("onlineTitle")}</h3>
          <p className="mt-1 text-sm text-[#2E3A46]">{t("onlineHint")}</p>
          <form action={`/api/admission/pay/${encodeURIComponent(token)}`} method="post" className="mt-4">
            <button type="submit" className="inline-flex h-12 items-center gap-2 bg-[var(--site-main)] px-6 text-lg font-semibold text-white hover:bg-[var(--site-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)]" id="pay-online">
              {t("payOnline", { amount })}
            </button>
          </form>
        </div>
      )}

      {wallets.length > 0 && (
        <div className="border border-[#AEB7C0] p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-lg font-bold"><Smartphone className="size-5 text-[var(--site-main)]" />{t("manualTitle")}</h3>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-[#2E3A46]">
            <li>{t("step1", { amount })}</li>
            <li>
              {t("step2")}
              <ul className="mt-2 space-y-1.5" id="wallets">
                {wallets.map((w) => (
                  <li key={w.method} className="flex flex-wrap items-baseline gap-x-2 bg-[var(--site-tint)] px-3 py-2">
                    <span className="font-semibold">{t(`methods.${w.method}`)}</span>
                    <span className="font-mono text-base font-bold tracking-wide" data-wallet={w.method}>{w.number}</span>
                    <span className="text-xs text-[#56616D]">({t(`kinds.${w.kind}`)} — {t(`howTo.${w.kind}`)})</span>
                  </li>
                ))}
              </ul>
            </li>
            <li>{t("step3", { appNo })}</li>
            <li>{t("step4")}</li>
          </ol>
          {instructions && <p className="mt-3 whitespace-pre-line text-sm text-[#2E3A46]">{instructions}</p>}

          <form action={formAction} className="mt-5 space-y-4" id="manual-pay" noValidate>
            {state.error && <p role="alert" className="border-l-4 border-[#B42318] bg-[#FEF3F2] p-3 text-sm text-[#7A271A]" id="pay-error">{t(`refusals.${state.error}`)}</p>}
            <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="method" className={label}>{t("method")}</label>
                <select id="method" name="method" defaultValue={v.method || (wallets.length === 1 ? wallets[0].method : "")} className={field} aria-invalid={!!state.errors?.method}>
                  {wallets.length > 1 && <option value="">{t("pick")}</option>}
                  {wallets.map((w) => <option key={w.method} value={w.method}>{t(`methods.${w.method}`)}</option>)}
                </select>
                {err("method")}
              </div>
              <div>
                <label htmlFor="trxId" className={label}>{t("trxId")}</label>
                <input id="trxId" name="trxId" defaultValue={v.trxId} placeholder="8N4K2L9AP1" autoComplete="off" spellCheck={false} maxLength={30} className={`${field} font-mono uppercase`} aria-invalid={!!state.errors?.trxId} />
                {err("trxId")}
              </div>
              <div>
                <label htmlFor="senderPhone" className={label}>{t("senderPhone")}</label>
                <input id="senderPhone" name="senderPhone" defaultValue={v.senderPhone} inputMode="tel" placeholder="01XXXXXXXXX" maxLength={20} className={field} aria-invalid={!!state.errors?.senderPhone} />
                {err("senderPhone")}
              </div>
            </div>
            <button type="submit" disabled={pending} className="inline-flex h-11 items-center gap-2 border-2 border-[var(--site-main)] px-5 font-semibold text-[var(--site-main)] hover:bg-[var(--site-tint)] disabled:opacity-60" id="manual-submit">
              <Send className="size-4" />{pending ? t("sending") : t("submitTrx")}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
