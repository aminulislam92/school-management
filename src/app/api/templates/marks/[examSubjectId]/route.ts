// GET /api/templates/marks/77?exam=42&section=7 — the marks sheet as an Excel file to fill in
// offline (US-7.2), already holding the marks entered so far. Same rule as the page: a teacher
// gets only their own section + subject.
import { getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { markSheet } from "@/server/exams/marks";
import { marksTemplate } from "@/server/exams/marks-excel";
import { attachmentHeader, XLSX_TYPE } from "@/server/export/xlsx";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
const posInt = (v: string | null) => (v && /^\d{1,9}$/.test(v) && Number(v) > 0 ? Number(v) : null);

export async function GET(request: Request, { params }: { params: Promise<{ examSubjectId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "marks.enter")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "exams"); // the school's plan (T6.6)
  if (off) return off;

  const url = new URL(request.url);
  const examSubjectId = posInt((await params).examSubjectId);
  const examId = posInt(url.searchParams.get("exam"));
  const sectionId = posInt(url.searchParams.get("section"));
  if (!examSubjectId || !examId || !sectionId) return plain("Bad request", 400);
  const sheet = await markSheet(forSchool(school.id), user, examId, sectionId, examSubjectId);
  if (!sheet) return plain("Not found", 404);

  const t = await getTranslations("marks");
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const s = sheet.examSubject.split;
  const buffer = await marksTemplate({
    examId, sectionId, examSubjectId, split: s,
    title: `${sheet.exam.name} · ${name(sheet.section.class)} (${sheet.section.name}) · ${name(sheet.examSubject.subject)} ${sheet.examSubject.subject.code}`,
    labels: {
      studentId: "Student ID", roll: t("roll"), name: t("student"), absent: t("excel.absentCol"),
      parts: { written: t("parts.written"), mcq: t("parts.mcq"), practical: t("parts.practical") },
      howTo: t("excel.howTo"), sheet: t("excel.sheet"),
    },
    students: sheet.students.filter((x) => !x.left).map((x) => ({ studentCode: x.studentCode, roll: x.roll, name: name(x), mark: x.mark })),
  });
  const file = `marks-${sheet.section.class.nameEn.replace(/\s+/g, "")}-${sheet.section.name}-${sheet.examSubject.subject.code}.xlsx`;
  return new Response(new Uint8Array(buffer), {
    headers: { "Content-Type": XLSX_TYPE, "Content-Disposition": attachmentHeader(file), "Content-Length": String(buffer.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
