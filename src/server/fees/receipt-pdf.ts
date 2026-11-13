// A payment receipt as PDF (US-6.6). Staff: /api/pdf/receipt/12 (fee.collect). The portal:
// /portal/payments/12/pdf — only one's own child's, and a student only when the school lets
// students see fees (T5.16).
//   default (?size=a4) — one A4 sheet, two copies: the student's and the office's, cut between
//   ?size=a5 — one copy on A5;  ?size=thermal — 80 mm receipt-printer roll
// A4 / A5 carry a QR to the public check page (/r/…), the Student ID and the receipt number as
// barcodes, the dues at printing time, who prepared it and when, a seal, and the platform's
// credit line inside each copy (so not again in the page corner).
// Opens in the browser's PDF viewer, ready to print at 100%.
import "server-only";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can, PORTAL_ROLES } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { receiptData } from "./receipts";
import { portalOwnsPayment } from "@/server/portal/fees";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { RECEIPT_SIZES, receiptHtml, type ReceiptSize } from "@/server/pdf/templates/receipt";
import { amountInWords } from "@/server/services/amount-words";
import { barcodeText, code128Svg, qrSvg } from "@/server/pdf/barcode";
import { getPdfCredit } from "@/server/pdf/credit";
import { receiptCode } from "./receipt-verify";
import { receiptBarcodeText } from "@/server/scanner/scan-rules";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** `mode` portal: a guardian's (or allowed student's) own child's receipt only — anything else is 404. */
export async function receiptPdf(request: Request, rawId: string, mode: "staff" | "portal" = "staff"): Promise<Response> {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  const portal = mode === "portal";
  if (portal ? !user.roles.some((r) => (PORTAL_ROLES as readonly string[]).includes(r)) : !can(user.roles, "fee.collect")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "fees", portal ? "portal" : null); // the school's plan (T6.6)
  if (off) return off;

  const id = Number(rawId);
  const sizeParam = new URL(request.url).searchParams.get("size") ?? "a4";
  const size: ReceiptSize = (RECEIPT_SIZES as readonly string[]).includes(sizeParam) ? (sizeParam as ReceiptSize) : "a4";
  const paper = size !== "thermal";
  const t = await getTranslations("receipt");
  // Another school's receipt simply isn't found.
  const sdb = forSchool(school.id);
  if (portal && !(Number.isInteger(id) && id > 0 && (await portalOwnsPayment(sdb, user, id)))) return plain(t("notFound"), 404);
  const data = Number.isInteger(id) && id > 0 ? await receiptData(sdb, id, { withLogo: paper, withDue: paper }) : null;
  if (!data) return plain(t("notFound"), 404);

  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const s = data.student;
  const money = (m: string) => `৳${format.number(Number(m), { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  // The school's own address as the browser used it (request.url holds the server's internal one).
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const tRole = await getTranslations("roles");
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const credit = paper ? await getPdfCredit() : undefined;
  const verifyUrl = `${proto}://${host}/r/${receiptCode(school.id, data.payment.id)}`;
  try {
    const pdf = await htmlToPdf(
      receiptHtml({
        data,
        size,
        bn,
        fontCss: await pdfFontCss(),
        date: format.dateTime(data.payment.paidAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }),
        money,
        words: amountInWords(data.payment.amount, bn ? "bn" : "en"),
        number: (n) => format.number(n),
        month: (year, month, withYear) =>
          format.dateTime(new Date(Date.UTC(year, month - 1, 15)), { month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }),
        extras: paper
          ? {
              qrSvg: qrSvg(verifyUrl),
              barcodeSvg: code128Svg(receiptBarcodeText(data.payment.receiptNo), { heightMm: 6.5, maxWidthMm: 32 })?.svg ?? null,
              studentBarcodeSvg: code128Svg(barcodeText(s.studentCode), { heightMm: 7, maxWidthMm: 30 })?.svg ?? null,
              verifyUrl,
              printedAt: when(new Date()),
              preparedAt: when(data.payment.createdAt),
              credit: credit ?? null,
            }
          : undefined,
        labels: {
          title: t("title"), receiptNo: t("receiptNo"), date: t("date"), student: t("student"), studentId: t("studentId"),
          classLine: t("classLine", { class: bn ? s.class.nameBn : s.class.nameEn, section: s.section, roll: s.roll }) + (s.group ? ` · ${bn ? s.group.nameBn : s.group.nameEn}` : ""),
          session: t("session"), guardian: t("guardian"), sl: t("sl"), description: t("description"), amount: t("amount"), total: t("total"),
          inWords: t("inWords"), method: t(`methods.${data.payment.method}`), methodLabel: t("method"), trxId: t("trxId"), collectedBy: t("collectedBy"),
          signature: t("signature"), void: t("void"), voidReason: t("voidReason"), footer: t("footer"), eiin: "EIIN", phone: t("phone"),
          studentCopy: t("studentCopy"), officeCopy: t("officeCopy"), paid: t("paid"), verify: t("verify"),
          printed: t("printed"), payerSign: t("payerSign"), cutHere: t("cutHere"),
          paidBefore: t("paidBefore"), totalPaid: t("totalPaid"), remaining: t("remaining"), preparedBy: t("preparedBy"),
          preparedRole: data.payment.collectedBy.role ? tRole(data.payment.collectedBy.role) : null,
          sealReceived: t("sealReceived"), sealDue: t("sealDue"), lateFee: t("lateFee"), lateWaiver: t("lateWaiver"),
        },
      }),
      size === "thermal" ? { rollWidth: "80mm" } : { credit: null }, // paper: the credit is already in each copy
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="receipt-${data.payment.receiptNo}${size === "a4" ? "" : `-${size === "thermal" ? "80mm" : "a5"}`}.pdf"`,
        "Content-Length": String(pdf.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    // No browser on this server: say so plainly instead of a blank error page.
    if (e instanceof PdfEngineError) return plain(`${t("noEngine")}\n\n${e.message}`, 503);
    throw e;
  }
}
