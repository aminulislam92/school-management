// A help request's PDF response (T6.16), in the reader's language: the same record for the school
// admin and the super admin; the caller has checked who may see it.
import "server-only";
import { getFormatter, getTranslations } from "next-intl/server";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { type HelpPdfLabels, helpRequestHtml } from "@/server/pdf/templates/help-request";
import { helpCheckCode, type HelpRecord } from "./help-proof";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function helpPdfResponse(record: HelpRecord): Promise<Response> {
  const t = await getTranslations("help");
  const format = await getFormatter();
  const keys = ["title", "number", "school", "requestedBy", "createdAt", "category", "subject", "phone", "status", "request", "answers", "none", "platform", "schoolSide", "checkCode", "checkHint", "printedAt"] as const;
  const labels = Object.fromEntries(keys.map((k) => [k, t(`pdf.${k}`)])) as HelpPdfLabels;
  try {
    const pdf = await htmlToPdf(
      helpRequestHtml({
        record,
        code: helpCheckCode(record),
        fontCss: await pdfFontCss(),
        labels,
        when: (d) => format.dateTime(d, { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Dhaka" }),
        category: t(`categories.${record.category}`),
        status: t(`statuses.${record.status}`),
        printedAt: new Date(),
      }),
    );
    return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${record.number}.pdf"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof PdfEngineError) return plain(e.message, 503);
    throw e;
  }
}
