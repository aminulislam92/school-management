// GET /api/pdf/admit-cards/5?class=9     — every studying student of that class (2 per A4 page)
// GET /api/pdf/admit-cards/5?section=12  — one section
// GET /api/pdf/admit-cards/5?student=7   — one student
// ADMIN and office staff (they print ID cards too). Only the exam's own classes.
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { audit } from "@/server/audit";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { admitCardData, type AdmitWhich } from "@/server/exams/admit-cards";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { admitCardsHtml } from "@/server/pdf/templates/admit-card";
import { clockLabel } from "@/server/services/exam-routine";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
const posInt = (v: string | null) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export async function GET(request: Request, { params }: { params: Promise<{ examId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "certificate.print")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "exams"); // the school's plan (T6.6)
  if (off) return off;
  const t = await getTranslations("admitCard");

  const examId = posInt((await params).examId);
  const url = new URL(request.url);
  const [classId, sectionId, studentId] = ["class", "section", "student"].map((k) => posInt(url.searchParams.get(k)));
  const which: AdmitWhich | null = studentId ? { studentId } : sectionId ? { sectionId } : classId ? { classId } : null;
  if (!examId || !which) return plain(t("choose"), 400);
  const sdb = forSchool(school.id); // another school's exam or students simply give no cards
  const data = await admitCardData(sdb, examId, which);
  if (!data) return plain(t("none"), 404);

  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  try {
    const pdf = await htmlToPdf(
      admitCardsHtml({
        data,
        bn,
        fontCss: await pdfFontCss(),
        number: (n) => format.number(n),
        day: (ymd) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "short", weekday: "short", timeZone: "UTC" }),
        clock: (hhmm) => clockLabel(hhmm, bn),
        labels: {
          title: t("title"), session: t("session"), student: t("student"), studentId: t("studentId"), class: t("class"), section: t("section"), group: t("group"), roll: t("roll"),
          routine: t("routine"), date: t("date"), subject: t("subject"), code: t("code"), noDate: t("noDate"), photo: t("photo"), time: t("time"),
          rules: [t("rules.one"), t("rules.two"), t("rules.three")], classTeacher: t("classTeacher"), headTeacher: t("headTeacher"), eiin: "EIIN",
        },
      }),
      { creditInside: true }, // the sheet has no margin: the credit goes in the card's bottom edge
    );
    await audit(sdb, {
      schoolId: school.id, userId: user.id, action: "PRINT", entity: "AdmitCard",
      entityId: `exam:${examId}/${"studentId" in which ? `student:${which.studentId}` : "sectionId" in which ? `section:${which.sectionId}` : `class:${which.classId}`}`,
      after: { cards: data.cards.length },
    });
    const name = data.cards.length === 1 ? `admit-card-${data.cards[0].studentCode}` : `admit-cards-exam-${examId}`;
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
