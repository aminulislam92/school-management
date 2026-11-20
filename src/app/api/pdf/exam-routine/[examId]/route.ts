// GET /api/pdf/exam-routine/5 — the exam routine as a PDF (T9.2): every class of the exam, the
// subjects in the routine by date. Any staff member may download it (it is no secret: parents
// see it in the portal and it goes out as a notice).
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { examRoutine } from "@/server/exams/routine";
import { examRoutinePdf } from "@/server/exams/routine-pdf";
import { PdfEngineError } from "@/server/pdf/engine";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ examId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "student.read")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "exams"); // the school's plan (T6.6)
  if (off) return off;
  const t = await getTranslations("examRoutine");
  const examId = Number((await params).examId);
  const data = Number.isInteger(examId) && examId > 0 ? await examRoutine(forSchool(school.id), examId) : null;
  if (!data) return plain("Not found", 404);
  if (data.routine.dates.length === 0) return plain(t("emptyPdf"), 404);
  await connection();
  try {
    const pdf = await examRoutinePdf(data, school);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="exam-routine-${examId}.pdf"`,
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
