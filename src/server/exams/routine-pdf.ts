// The exam routine's PDF (T9.2): for the download link and for the notice it is published as.
import "server-only";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly } from "@/lib/dates";
import { htmlToPdf, pdfFontCss } from "@/server/pdf/engine";
import { examRoutineHtml, routineIsWide } from "@/server/pdf/templates/exam-routine";
import { clockLabel } from "@/server/services/exam-routine";
import type { ExamRoutine } from "./routine";

/** The PDF bytes. Throws PdfEngineError when this server can't make PDFs. */
export async function examRoutinePdf(data: ExamRoutine, school: { nameBn: string; nameEn: string }): Promise<Buffer> {
  const t = await getTranslations("examRoutine");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  return htmlToPdf(
    examRoutineHtml({
      data, school, bn, fontCss: await pdfFontCss(),
      day: (ymd) => format.dateTime(dateOnly(ymd), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
      clock: (hhmm) => clockLabel(hhmm, bn),
      printed: format.dateTime(new Date(), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }),
      labels: { title: t("title"), date: t("date"), usual: t("usual"), undated: t("undated"), irregular: t("irregularShort"), head: t("headTeacher"), printed: t("printed") },
    }),
    { landscape: routineIsWide(data) },
  );
}
