// The admit cards' PDF, the same for the office (a whole class) and the parent (their child):
// the labels in the school's language of the moment, the test's time in Dhaka time.
import "server-only";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dhakaWhen } from "@/lib/dates";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { admissionCardsHtml } from "@/server/pdf/templates/admission-card";
import type { ExamCardData } from "./admission-exam";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** The PDF as a response (inline, not kept), or a plain message when this server can't make PDFs. */
export async function admissionCardsResponse(data: ExamCardData, fileName: string): Promise<Response> {
  const t = await getTranslations("admissionCard");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  try {
    const pdf = await htmlToPdf(
      admissionCardsHtml({
        data,
        bn,
        fontCss: await pdfFontCss(),
        number: (n) => format.number(n),
        when: dhakaWhen(data.exam.at, bn),
        labels: {
          title: t("title"), test: t("test"), session: t("session"), roll: t("roll"), name: t("name"), father: t("father"), mother: t("mother"), class: t("class"), appNo: t("appNo"),
          when: t("when"), where: t("where"), room: t("room"), seat: t("seat"), photo: t("photo"), rulesTitle: t("rulesTitle"), rules: [t("rules.bring"), t("rules.early"), t("rules.devices")], headTeacher: t("headTeacher"), eiin: "EIIN",
        },
      }),
      { creditInside: true }, // the sheet has no margin: the credit goes in the card's bottom edge
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${fileName}.pdf"`,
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
