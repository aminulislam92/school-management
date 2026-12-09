// GET /api/pdf/income-receipt/12 — the A5 receipt for money received besides fees (T21.3), for the
// giver. expense.manage (who enter it) or report.finance; the money module; another school's
// entry is simply not found.
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { incomeReceipt } from "@/server/finance/income";
import { headName } from "@/server/finance/heads-schema";
import { getPdfCredit } from "@/server/pdf/credit";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { incomeReceiptHtml } from "@/server/pdf/templates/income-receipt";
import { amountInWords } from "@/server/services/amount-words";
import { fileDataUri } from "@/server/storage/data-uri";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "expense.manage") && !can(user.roles, "report.finance")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "fees");
  if (off) return off;
  const id = Number((await params).id);
  const r = Number.isInteger(id) && id > 0 ? await incomeReceipt(forSchool(school.id), id) : null;
  if (!r) return plain("Not found", 404);

  const bn = (await getLocale()) === "bn";
  const t = await getTranslations("financeIncome.receipt");
  const tm = await getTranslations("receipt.methods");
  const format = await getFormatter();
  const s = r.school;
  try {
    const pdf = await htmlToPdf(
      incomeReceiptHtml({
        school: { name: bn ? s.nameBn : s.nameEn, address: [s.addressLine, s.upazila, s.district].filter(Boolean).join(", "), eiin: s.eiin, phone: s.phone, logo: await fileDataUri(s.logoUrl) },
        receipt: {
          receiptNo: r.receiptNo, date: format.dateTime(new Date(`${r.date}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" }),
          fromName: r.fromName, fromPhone: r.fromPhone, fromAddress: r.fromAddress, head: headName(r.head, bn), grant: r.grant?.title ?? null,
          amount: `৳${format.number(Number(r.amount), { maximumFractionDigits: 2 })}`, words: amountInWords(r.amount, bn ? "bn" : "en"),
          method: tm(r.method), note: r.note, receivedBy: r.receivedBy ? (bn ? r.receivedBy.nameBn : r.receivedBy.nameEn) : null,
          isVoid: r.status === "VOID", voidReason: r.voidReason,
        },
        labels: {
          title: t("title"), receiptNo: t("receiptNo"), date: t("date"), from: t("from"), phone: t("phone"), address: t("address"), head: t("head"), grant: t("grant"),
          amount: t("amount"), inWords: t("inWords"), method: t("method"), note: t("note"), receivedBy: t("receivedBy"), giverSign: t("giverSign"), officeSign: t("officeSign"),
          void: t("void"), voidReason: t("voidReason"), eiin: "EIIN", thanks: t("thanks"),
        },
        fontCss: await pdfFontCss(),
        credit: await getPdfCredit(),
      }),
      { credit: null }, // the credit line is inside the sheet
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${r.receiptNo}.pdf"`,
        "Content-Length": String(pdf.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof PdfEngineError) return plain(`${t("noEngine")}\n\n${e.message}`, 503);
    throw e;
  }
}
