// GET /api/pdf/lesson-plans?section=12&week=2026-11-28 — a section's published class plans for
// one week, with the head teacher's signature (T15.6). An approver (lessonPlan.approve) for any
// section; a teacher for a section where they teach a subject this year. The plan's module.
import { connection } from "next/server";
import type { DateTimeFormatOptions } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { addDays, dateOnly, isYmd, toDhakaYmd } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { mayPrintSection, sectionWeekForPrint } from "@/server/lessons/lesson-plans";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { lessonPlansHtml } from "@/server/pdf/templates/lesson-plans";
import { weekStartOf } from "@/server/services/lesson-plan";
import { fileDataUri } from "@/server/storage/data-uri";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "lessonPlan.write")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "lessonplan");
  if (off) return off;
  const url = new URL(request.url);
  const sectionId = Number(url.searchParams.get("section"));
  if (!Number.isInteger(sectionId) || sectionId <= 0) return plain("Not found", 404);
  await connection();
  const asked = url.searchParams.get("week") ?? "";
  const saturday = weekStartOf(isYmd(asked) ? asked : toDhakaYmd(new Date()));
  const sdb = forSchool(school.id);
  if (!(await mayPrintSection(sdb, { id: user.id, roles: user.roles, canApprove: can(user.roles, "lessonPlan.approve") }, sectionId))) return plain("Not found", 404);
  const data = await sectionWeekForPrint(sdb, sectionId, saturday);
  if (!data) return plain("Not found", 404);

  const t = await getTranslations("lessonPlans.pdf");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const s = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true } });
  const [logo, signature] = await Promise.all([fileDataUri(s.logoUrl), fileDataUri(s.signatureUrl)]);
  const day = (ymd: string, opts: DateTimeFormatOptions) => format.dateTime(dateOnly(ymd), { ...opts, timeZone: "UTC" });
  try {
    const pdf = await htmlToPdf(
      lessonPlansHtml({
        school: { nameBn: s.nameBn, nameEn: s.nameEn, address: [s.addressLine, s.upazila, s.district].filter(Boolean).join(", "), logo, signature },
        section: `${bn ? data.section.class.nameBn || data.section.class.nameEn : data.section.class.nameEn} — ${data.section.name}`,
        weekLabel: `${day(saturday, { day: "numeric", month: "short" })} – ${day(addDays(saturday, 6), { day: "numeric", month: "short", year: "numeric" })}`,
        plans: data.plans,
        day: (ymd) => day(ymd, { weekday: "long", day: "numeric", month: "short" }),
        labels: {
          title: t("title"), week: t("week"), subject: t("subject"), day: t("day"), wholeWeek: t("wholeWeek"), topic: t("topic"), outcomes: t("outcomes"),
          method: t("method"), materials: t("materials"), assessment: t("assessment"), teacher: t("teacher"), head: t("head"), printed: t("printed"), none: t("none"),
        },
        bn,
        fontCss: await pdfFontCss(),
        printed: format.dateTime(new Date(), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }),
      }),
      { landscape: true },
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="lesson-plans-${sectionId}-${saturday}.pdf"`,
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
