// A payment receipt as PDF (US-6.6). Staff: /api/pdf/receipt/12 (fee.collect). The portal:
// /portal/payments/12/pdf — only one's own child's, and a student only when the school lets
// students see fees (T5.16).
//   ?size=thermal — 80 mm receipt-printer roll; otherwise A5 (an ordinary printer).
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
  const sizeParam = new URL(request.url).searchParams.get("size") ?? "a5";
  const size: ReceiptSize = (RECEIPT_SIZES as readonly string[]).includes(sizeParam) ? (sizeParam as ReceiptSize) : "a5";
  const t = await getTranslations("receipt");
  // Another school's receipt simply isn't found.
  const sdb = forSchool(school.id);
  if (portal && !(Number.isInteger(id) && id > 0 && (await portalOwnsPayment(sdb, user, id)))) return plain(t("notFound"), 404);
  const data = Number.isInteger(id) && id > 0 ? await receiptData(sdb, id, { withLogo: size === "a5" }) : null;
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
