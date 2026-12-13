// GET /api/pdf/class-routine?section=12 — one section's weekly class routine as a PDF
// GET /api/pdf/class-routine?all=1      — every section that has a routine, a page each
// GET /api/pdf/class-routine?mine=1     — the logged-in teacher's own week
// GET /api/pdf/class-routine?staff=7    — a teacher's week (academic.manage)
// The section routines are no secret (families see them in the portal): any staff member who can
// read students may print them. The school's plan must have the routine module.
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { sectionSheets, teacherSheet, type RoutinePrint } from "@/server/academic/routine-print";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { classRoutineHtml } from "@/server/pdf/templates/class-routine";
import { DAYS } from "@/server/services/routine";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
const posInt = (v: string | null) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  const off = await featureRefusal(user, "routine"); // the school's plan (T6.6)
  if (off) return off;
  const t = await getTranslations("classRoutinePdf");
  const sdb = forSchool(school.id);
  const q = new URL(request.url).searchParams;

  let data: RoutinePrint | null = null;
  let fileName = "class-routine";
  if (q.get("mine") === "1" || q.get("staff")) {
    const staffId = q.get("mine") === "1"
      ? (await sdb.staff.findFirst({ where: { userId: user.id }, select: { id: true } }))?.id ?? null
      : can(user.roles, "academic.manage") ? posInt(q.get("staff")) : null;
    if (!staffId) return plain(q.get("mine") === "1" ? t("noStaff") : "Forbidden", q.get("mine") === "1" ? 404 : 403);
    data = await teacherSheet(sdb, staffId);
    fileName = `routine-teacher-${staffId}`;
  } else {
    if (!can(user.roles, "student.read")) return plain("Forbidden", 403);
    const sectionId = q.get("all") === "1" ? "all" : posInt(q.get("section"));
    if (!sectionId) return plain(t("choose"), 400);
    data = await sectionSheets(sdb, sectionId);
    fileName = sectionId === "all" ? "class-routine-all" : `class-routine-${sectionId}`;
  }
  if (!data || data.sheets.length === 0) return plain(t("empty"), 404);

  await connection(); // the print time
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const tdays = await getTranslations("generalSettings.days");
  try {
    const pdf = await htmlToPdf(
      classRoutineHtml({
        data, school, bn, fontCss: await pdfFontCss(),
        time: (hhmm) => {
          const h = Number(hhmm.slice(0, 2));
          return format.number(h % 12 === 0 ? 12 : h % 12) + ":" + hhmm.slice(3, 5).replace(/\d/g, (d) => (bn ? "০১২৩৪৫৬৭৮৯"[Number(d)] : d));
        },
        printed: format.dateTime(new Date(), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }),
        labels: {
          title: t("title"), teacherTitle: t("teacherTitle"), day: t("day"), period: (n) => t("period", { n }), break: t("break"),
          shift: { MORNING: t("shift.MORNING"), DAY: t("shift.DAY") }, classTeacher: t("classTeacher"), head: t("head"), printed: t("printed"),
          room: t("room"), free: t("free"), days: Object.fromEntries(DAYS.map((d) => [d, tdays(d)])),
        },
      }),
      { landscape: true },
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
    if (e instanceof PdfEngineError) return plain(`${t("noEngine")}\n\n${e.message}`, 503);
    throw e;
  }
}
