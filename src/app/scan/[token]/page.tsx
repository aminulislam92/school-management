// /scan/<token> — a phone as a wireless barcode scanner for one computer (opened from the QR the
// computer shows). Public: the token in the address is the proof. No login on the phone.
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { pairingForPhone } from "@/server/scanner/scanner";
import { ScannerPhone } from "./scanner-phone";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function ScanPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main className="mx-auto min-h-screen max-w-md p-4">
      <Suspense fallback={<p className="p-6 text-center text-sm text-muted-foreground">…</p>}>
        <Scan params={params} />
      </Suspense>
    </main>
  );
}

async function Scan({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await connection(); // the QR's expiry is checked against the current time
  const t = await getTranslations("scanner.phone");
  const found = await pairingForPhone(token);
  if (!found) {
    return (
      <div className="space-y-2 rounded-lg border p-6 text-center" id="scan-expired">
        <h1 className="text-lg font-semibold">{t("expiredTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("expired")}</p>
      </div>
    );
  }
  const bn = (await getLocale()) === "bn";
  return <ScannerPhone token={token} school={bn ? found.school.nameBn : found.school.nameEn} />;
}
