// GET /api/templates/marks-section?exam=42&section=7 — every subject of one section in ONE Excel
// file (a tabulation sheet) to fill in offline, holding the marks entered so far. A teacher gets
// only their own subjects of that section; the admin all of them.
import { getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { sectionSheets, sectionTemplate } from "@/server/exams/section-marks";
import { attachmentHeader, XLSX_TYPE } from "@/server/export/xlsx";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
const posInt = (v: string | null) => (v && /^\d{1,9}$/.test(v) && Number(v) > 0 ? Number(v) : null);

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "marks.enter")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "exams"); // the school's plan (T6.6)
  if (off) return off;
  const url = new URL(request.url);
  const examId = posInt(url.searchParams.get("exam"));
  const sectionId = posInt(url.searchParams.get("section"));
  if (!examId || !sectionId) return plain("Bad request", 400);
  const sheets = await sectionSheets(forSchool(school.id), user, examId, sectionId);
  if (!sheets) return plain("Not found", 404);

  const t = await getTranslations("marks");
  const bn = (await getLocale()) === "bn";
  const first = sheets[0];
  const cls = bn ? first.section.class.nameBn : first.section.class.nameEn;
  const buffer = await sectionTemplate(examId, sectionId, sheets, {
    title: `${first.exam.name} · ${cls} (${first.section.name}) · ${t("section.allSubjects")}`,
    studentId: "Student ID", roll: t("roll"), name: t("student"),
    parts: { written: t("parts.written"), mcq: t("parts.mcq"), practical: t("parts.practical") },
    howTo: t("section.howTo"), sheet: t("excel.sheet"),
  }, bn);
  const file = `marks-${first.section.class.nameEn.replace(/\s+/g, "")}-${first.section.name}-all.xlsx`;
  return new Response(new Uint8Array(buffer), {
    headers: { "Content-Type": XLSX_TYPE, "Content-Disposition": attachmentHeader(file), "Content-Length": String(buffer.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
