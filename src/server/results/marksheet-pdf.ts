// Shared by the two marksheet PDF routes: one student (/api/pdf/marksheet/[resultId]) and a
// whole result batch (/api/pdf/marksheets/[batchId]?section=12).
import "server-only";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { audit } from "@/server/audit";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { marksheetHtml, type MarksheetLabels } from "@/server/pdf/templates/marksheet";
import { marksheetData, type MarksheetWhich } from "./marksheet";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

const LABELS = [
  "title", "finalResult", "session", "student", "father", "mother", "studentId", "class", "section", "group", "roll",
  "sl", "code", "subject", "fullMarks", "obtained", "weightedNote", "grade", "point", "fourth", "absent", "leftOut", "missing",
  "total", "gpa", "letter", "result", "passed", "failed", "merit", "sectionMerit", "failedSubjects", "gradeTable", "marksRange",
  "classTeacher", "guardian", "headTeacher", "draft", "draftNote", "publishedOn", "phone",
] as const satisfies readonly (keyof MarksheetLabels)[];

export async function marksheetPdf(which: MarksheetWhich | null): Promise<Response> {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "result.review")) return plain("Forbidden", 403);
  const t = await getTranslations("marksheet");
  if (!which) return plain(t("notFound"), 404);

  await connection();
  const sdb = forSchool(school.id); // another school's result simply isn't found
  const data = await marksheetData(sdb, user, which, new Date());
  if (!data) return plain(t("notFound"), 404); // or not this class teacher's section

  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const labels = Object.fromEntries(LABELS.map((k) => [k, t(k)])) as Omit<MarksheetLabels, "eiin">;
  try {
    const pdf = await htmlToPdf(
      marksheetHtml({
        data,
        bn,
        fontCss: await pdfFontCss(),
        number: (n) => format.number(n, { maximumFractionDigits: 2 }),
        fixed2: (n) => format.number(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        date: (d) => format.dateTime(d, { dateStyle: "medium", timeZone: "Asia/Dhaka" }),
        labels: { ...labels, eiin: "EIIN" },
      }),
    );
    await audit(sdb, {
      schoolId: school.id, userId: user.id, action: "PRINT", entity: "Marksheet",
      entityId: "resultId" in which ? `result:${which.resultId}` : `batch:${which.batchId}${which.sectionId ? `/section:${which.sectionId}` : ""}`,
      after: { marksheets: data.students.length, draft: data.batch.draft },
    });
    const one = data.students.length === 1 && "resultId" in which;
    const name = one ? `marksheet-${data.students[0].studentCode}` : `marksheets-${data.batch.session}-${data.batch.class.nameEn}`.replace(/[^\w.-]+/g, "-");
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
