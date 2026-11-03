// GET /api/pdf/receipt/12            — A5 receipt (an ordinary printer)
// GET /api/pdf/receipt/12?size=thermal — 80 mm receipt-printer roll
// Opens in the browser's PDF viewer, ready to print at 100%.
// (Guardians will get their own children's receipts from the portal, phase 6.)
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { receiptData } from "@/server/fees/receipts";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { RECEIPT_SIZES, receiptHtml, type ReceiptSize } from "@/server/pdf/templates/receipt";
import { amountInWords } from "@/server/services/amount-words";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "fee.collect")) return plain("Forbidden", 403);

  const id = Number((await params).paymentId);
  const sizeParam = new URL(request.url).searchParams.get("size") ?? "a5";
  const size: ReceiptSize = (RECEIPT_SIZES as readonly string[]).includes(sizeParam) ? (sizeParam as ReceiptSize) : "a5";
  const t = await getTranslations("receipt");
  // Another school's receipt simply isn't found.
  const data = Number.isInteger(id) && id > 0 ? await receiptData(forSchool(school.id), id, { withLogo: size === "a5" }) : null;
  if (!data) return plain(t("notFound"), 404);

  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const s = data.student;
  try {
    const pdf = await htmlToPdf(
      receiptHtml({
        data,
        size,
        bn,
        fontCss: await pdfFontCss(),
        date: format.dateTime(data.payment.paidAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }),
        money: (m) => `৳${format.number(Number(m), { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`,
        words: amountInWords(data.payment.amount, bn ? "bn" : "en"),
        number: (n) => format.number(n),
        labels: {
          title: t("title"), receiptNo: t("receiptNo"), date: t("date"), student: t("student"), studentId: t("studentId"),
          classLine: t("classLine", { class: bn ? s.class.nameBn : s.class.nameEn, section: s.section, roll: s.roll }) + (s.group ? ` · ${bn ? s.group.nameBn : s.group.nameEn}` : ""),
          session: t("session"), guardian: t("guardian"), sl: t("sl"), description: t("description"), amount: t("amount"), total: t("total"),
          inWords: t("inWords"), method: t(`methods.${data.payment.method}`), methodLabel: t("method"), trxId: t("trxId"), collectedBy: t("collectedBy"),
          signature: t("signature"), void: t("void"), voidReason: t("voidReason"), footer: t("footer"), eiin: "EIIN", phone: t("phone"),
        },
      }),
      size === "thermal" ? { rollWidth: "80mm" } : {},
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="receipt-${data.payment.receiptNo}${size === "thermal" ? "-80mm" : ""}.pdf"`,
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
