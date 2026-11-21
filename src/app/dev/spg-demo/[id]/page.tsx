// /dev/spg-demo/<session> — the pretend Sonali Payment Gateway page (development only; see
// src/server/admission/spg-demo.ts). Shows the fee, the gateway's charge for the payer, the total,
// and three buttons.
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { demoCharge, demoSpgPayment } from "@/server/admission/spg-demo";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function SpgDemoPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="flex min-h-screen items-start justify-center bg-[#f3f6f4] p-4 pt-10">
      <Suspense fallback={null}>
        <Demo params={params} />
      </Suspense>
    </main>
  );
}

async function Demo({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  if (process.env.NODE_ENV === "production") notFound();
  const { id } = await params;
  const t = await getTranslations("spgDemo");
  const format = await getFormatter();
  const p = demoSpgPayment(id);
  if (!p) notFound();
  const open = p.state === "created";
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const charge = demoCharge(p.amount);
  const total = (Number(p.amount) + Number(charge)).toFixed(2);
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-xl bg-white shadow-lg" id="spg-demo">
      <div className="bg-[#0b6b3a] px-5 py-4 text-white">
        <p className="text-lg font-bold">Sonali Payment Gateway · {t("demo")}</p>
        <p className="text-xs opacity-90">{t("notReal")}</p>
      </div>
      <div className="space-y-3 p-5">
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-neutral-500">{t("payer")}</dt><dd>{p.name}</dd></div>
          <div className="flex justify-between"><dt className="text-neutral-500">{t("fee")}</dt><dd className="tabular-nums">{taka(p.amount)}</dd></div>
          <div className="flex justify-between"><dt className="text-neutral-500">{t("charge")}</dt><dd className="tabular-nums">{taka(charge)}</dd></div>
          <div className="flex justify-between border-t pt-1 font-semibold"><dt>{t("total")}</dt><dd className="tabular-nums" id="spg-demo-total">{taka(total)}</dd></div>
          <div className="flex justify-between"><dt className="text-neutral-500">{t("invoice")}</dt><dd className="font-mono text-xs">{p.invoice}</dd></div>
        </dl>
        {open ? (
          <form method="post" action={`/api/dev/spg-demo/${id}`} className="grid gap-2">
            <button name="choice" value="success" className="rounded-md bg-[#0b6b3a] px-4 py-2.5 font-semibold text-white" id="demo-success">{t("success")}</button>
            <button name="choice" value="failure" className="rounded-md border px-4 py-2 text-sm" id="demo-failure">{t("failure")}</button>
            <button name="choice" value="cancel" className="rounded-md border px-4 py-2 text-sm" id="demo-cancel">{t("cancel")}</button>
          </form>
        ) : (
          <p className="text-sm text-neutral-600">{t("over")}</p>
        )}
        <p className="text-xs text-neutral-500">{t("how")}</p>
      </div>
    </div>
  );
}
