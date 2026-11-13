// /dev/bkash-demo/<paymentID> — the pretend bKash payment page (development only; see
// src/server/admission/bkash-demo.ts). Shows the amount and invoice, and three buttons.
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { demoPayment } from "@/server/admission/bkash-demo";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function BkashDemoPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="flex min-h-screen items-start justify-center bg-[#f4f4f6] p-4 pt-10">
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
  const t = await getTranslations("bkashDemo");
  const p = demoPayment(id);
  if (!p) notFound();
  const open = p.state === "created";
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-xl bg-white shadow-lg" id="bkash-demo">
      <div className="bg-[#e2136e] px-5 py-4 text-white">
        <p className="text-lg font-bold">bKash · {t("demo")}</p>
        <p className="text-xs opacity-90">{t("notReal")}</p>
      </div>
      <div className="space-y-3 p-5">
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-neutral-500">{t("amount")}</dt><dd className="font-semibold">৳ {p.amount}</dd></div>
          <div className="flex justify-between"><dt className="text-neutral-500">{t("invoice")}</dt><dd className="font-mono text-xs">{p.invoice}</dd></div>
          <div className="flex justify-between"><dt className="text-neutral-500">{t("payer")}</dt><dd className="font-mono text-xs">{p.payer}</dd></div>
        </dl>
        {open ? (
          <form method="post" action={`/api/dev/bkash-demo/${id}`} className="grid gap-2">
            <button name="choice" value="success" className="rounded-md bg-[#e2136e] px-4 py-2.5 font-semibold text-white" id="demo-success">{t("success")}</button>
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
