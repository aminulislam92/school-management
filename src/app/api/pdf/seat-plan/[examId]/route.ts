// GET /api/pdf/seat-plan/5?classes=9,10&rooms=101,40%0A102,40&mix=1 — the seat plan as PDF:
// a summary page, then one page per room for its door. Same query as the page's form.
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { seatPlanData } from "@/server/exams/admit-cards";
import { parseSeatQuery } from "@/server/exams/seat-query";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { seatPlanHtml } from "@/server/pdf/templates/seat-plan";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: Promise<{ examId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "certificate.print")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "exams"); // the school's plan (T6.6)
  if (off) return off;
  const t = await getTranslations("seatPlan");

  const examId = Number((await params).examId);
  const search = new URL(request.url).searchParams;
  const q = parseSeatQuery(Object.fromEntries(search.entries()));
  if (!q.rooms?.ok || q.classIds.length === 0) return plain(t("errors.incomplete"), 400);
  const data = Number.isInteger(examId) && examId > 0 ? await seatPlanData(forSchool(school.id), examId, q.classIds, q.rooms.rooms, q.mix) : null;
  if (!data || data.students === 0) return plain(t("none"), 404);

  await connection();
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  try {
    const pdf = await htmlToPdf(
      seatPlanHtml({
        data,
        bn,
        fontCss: await pdfFontCss(),
        number: (n) => format.number(n),
        printed: format.dateTime(new Date(), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }),
        labels: {
          title: t("title"), summary: t("summary"), room: t("room"), seats: t("seats"), who: t("who"), seat: t("seat"), class: t("class"), section: t("section"), roll: t("roll"),
          student: t("student"), studentId: t("studentId"), mixed: t("mixed"), short: t("short", { n: data.short }), printed: t("printed"), count: (n) => t("count", { n }),
        },
      }),
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="seat-plan-exam-${examId}.pdf"`,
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
