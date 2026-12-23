// GET /api/pdf/result-sheet/24?list=tabulation|merit|meritAll|failed&section=12 — a result list as PDF
// (US-7.6). Same people as the review page: the admin, a class teacher for their own section.
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { resultSheetHtml } from "@/server/pdf/templates/result-sheet";
import { sheetData, sheetKindOf } from "@/server/results/sheets-data";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: Promise<{ batchId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "result.review")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "exams"); // the school's plan (T6.6)
  if (off) return off;
  const t = await getTranslations("resultSheets");

  const id = Number((await params).batchId);
  const url = new URL(request.url);
  const kind = sheetKindOf(url.searchParams.get("list"));
  const section = Number(url.searchParams.get("section"));
  await connection();
  const now = new Date();
  const data = Number.isInteger(id) && id > 0 ? await sheetData(forSchool(school.id), user, id, Number.isInteger(section) && section > 0 ? section : undefined, now, { withLogo: true }) : null;
  if (!data) return plain(t("notFound"), 404);

  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const rows = kind === "tabulation" ? data.tabulation.rows.length : data[kind].length;
  try {
    const pdf = await htmlToPdf(
      resultSheetHtml({
        kind,
        data,
        bn,
        fontCss: await pdfFontCss(),
        number: (n) => format.number(n, { maximumFractionDigits: 2 }),
        fixed2: (n) => format.number(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        printed: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }),
        labels: {
          titles: { tabulation: t("titles.tabulation"), merit: t("titles.merit"), meritAll: t("titles.meritAll"), failed: t("titles.failed") },
          finalResult: t("finalResult"), session: t("session"), section: t("section"), allSections: t("allSections"), draft: t("draft"),
          sl: t("sl"), roll: t("roll"), student: t("student"), studentId: t("studentId"), total: t("total"), gpa: t("gpa"), grade: t("grade"), result: t("result"),
          merit: t("merit"), sectionMerit: t("sectionMerit"), passed: t("passed"), failed: t("failed"), failedIn: t("failedIn"), absent: t("absent"), missing: t("missing"), fourth: t("fourth"), notCounted: t("notCounted"),
          count: t("count", { n: rows }), classTeacher: t("classTeacher"), headTeacher: t("headTeacher"), printed: t("printed"), eiin: "EIIN", none: t(`none.${kind}`),
        },
      }),
    );
    const name = `${kind}-${data.d.batch.session.name}-${data.d.batch.class.nameEn}${data.section ? `-${data.section}` : ""}`.replace(/[^\w.-]+/g, "-");
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${name}.pdf"`,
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
