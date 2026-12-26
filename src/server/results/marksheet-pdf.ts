// Shared by the marksheet PDF routes: one student (/api/pdf/marksheet/[resultId]), a whole
// result batch (/api/pdf/marksheets/[batchId]?section=12), and the portal's own one
// (/portal/results/[id]/pdf: a guardian's or student's own child, only once visible), and the
// website's result search (/results/marksheet/<code>: a signed, hour-long link; no parents' names).
import "server-only";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { audit } from "@/server/audit";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can, PORTAL_ROLES } from "@/server/auth/permissions";
import { myChildren } from "@/server/portal/children";
import { visibleResultOwner } from "@/server/portal/results";
import { forSchool } from "@/server/db/school-db";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { marksheetHtml, type MarksheetLabels } from "@/server/pdf/templates/marksheet";
import { marksheetData, type MarksheetData, type MarksheetWhich } from "./marksheet";
import { publicMarksheetAllowed } from "./public-results";
import { resultIdFromCode } from "./public-results-rules";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

const LABELS = [
  "title", "finalResult", "session", "student", "father", "mother", "studentId", "class", "section", "group", "roll",
  "sl", "code", "subject", "fullMarks", "obtained", "weightedNote", "grade", "point", "fourth", "absent", "leftOut", "missing",
  "total", "gpa", "letter", "result", "passed", "failed", "merit", "sectionMerit", "failedSubjects", "gradeTable", "marksRange",
  "classTeacher", "guardian", "headTeacher", "draft", "draftNote", "publishedOn", "phone", "remark", "highest", "attendance", "attendanceDays", "roundingNote", "extraSubjects", "cq", "mcq", "practical", "subjectTotal",
] as const satisfies readonly (keyof MarksheetLabels)[];

export async function marksheetPdf(which: MarksheetWhich | null, mode: "staff" | "portal" = "staff"): Promise<Response> {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  const portal = mode === "portal";
  if (portal ? !user.roles.some((r) => (PORTAL_ROLES as readonly string[]).includes(r)) : !can(user.roles, "result.review")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "exams", portal ? "portal" : null); // the school's plan (T6.6)
  if (off) return off;
  const t = await getTranslations("marksheet");
  if (!which) return plain(t("notFound"), 404);

  await connection();
  const now = new Date();
  const sdb = forSchool(school.id); // another school's result simply isn't found
  if (portal) {
    // one result, of one of the user's own children, visible now — or "not found"
    const kids = (await myChildren(sdb, user)).map((c) => c.studentId);
    if (!("resultId" in which) || !(await visibleResultOwner(sdb, kids, which.resultId, now))) return plain(t("notFound"), 404);
  }
  const data = await marksheetData(sdb, user, which, now, { checked: portal });
  if (!data) return plain(t("notFound"), 404); // or not this class teacher's section

  const one = data.students.length === 1 && "resultId" in which;
  const name = one ? `marksheet-${data.students[0].studentCode}` : `marksheets-${data.batch.session}-${data.batch.class.nameEn}`.replace(/[^\w.-]+/g, "-");
  return renderPdf(data, name, () =>
    audit(sdb, {
      schoolId: school.id, userId: user.id, action: "PRINT", entity: "Marksheet",
      entityId: "resultId" in which ? `result:${which.resultId}` : `batch:${which.batchId}${which.sectionId ? `/section:${which.sectionId}` : ""}`,
      after: { marksheets: data.students.length, draft: data.batch.draft },
    }),
  );
}

/**
 * The website's marksheet (/results/marksheet/<code>): no login — the signed code from a search
 * that found this result is the proof, for an hour. Only while the website may still show it
 * (the search on, marks shown, the result visible and left on the website). The parents' names
 * stay off: a public page shows the student's own result, nothing about the family.
 */
export async function publicMarksheetPdf(code: string): Promise<Response> {
  const school = await getCurrentSchool();
  if (!school || school.status !== "ACTIVE") return plain("Not found", 404);
  const t = await getTranslations("marksheet");
  await connection();
  const now = new Date();
  const sdb = forSchool(school.id);
  const resultId = resultIdFromCode(school.id, code, now);
  if (!resultId || !(await publicMarksheetAllowed(sdb, resultId, now))) return plain(t("notFound"), 404);
  const data = await marksheetData(sdb, { id: 0, roles: [] }, { resultId }, now, { checked: true });
  if (!data) return plain(t("notFound"), 404);
  const open = { ...data, students: data.students.map((s) => ({ ...s, father: null, mother: null })) };
  return renderPdf(open, `marksheet-${data.students[0].studentCode}`);
}

async function renderPdf(data: MarksheetData, name: string, after?: () => Promise<unknown>): Promise<Response> {
  const t = await getTranslations("marksheet");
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
    await after?.();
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
