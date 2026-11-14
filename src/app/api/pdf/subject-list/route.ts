// GET /api/pdf/subject-list?class=3&section=12&group=1&q=… — the subject list as a PDF (A4
// landscape), with the same filters as /admin/students/subjects. Anyone who may see those
// students (teachers: their own classes / sections).
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dhakaWhen } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { subjectListHtml } from "@/server/pdf/templates/subject-list";
import { subjectFilterFor, subjectListTitle } from "@/server/students/subject-filter";
import { subjectTable } from "@/server/students/subject-list";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "student.read")) return plain("Forbidden", 403);
  const sdb = forSchool(school.id);
  const { viewingIds, filter } = await subjectFilterFor(sdb, user, Object.fromEntries(new URL(request.url).searchParams));
  const data = filter ? await subjectTable(sdb, filter, viewingIds) : null;
  if (!data || !filter) return plain("Not found", 404);

  const t = await getTranslations("subjectList");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const info = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, addressLine: true, upazila: true, district: true } });
  try {
    const pdf = await htmlToPdf(
      subjectListHtml({
        data,
        school: { nameBn: info.nameBn, nameEn: info.nameEn, address: [info.addressLine, info.upazila, info.district].filter(Boolean).join(", ") },
        heading: await subjectListTitle(sdb, data, filter, bn),
        bn,
        fontCss: await pdfFontCss(),
        number: (n) => format.number(n),
        problemText: (p) => t(`problems.${p.code}`, { n: p.n ?? 0, subject: p.subject ?? "" }),
        labels: {
          title: t("title"), section: t("section"), roll: t("roll"), studentId: t("studentId"), student: t("student"), religion: t("religion"),
          problems: t("problemsTitle"), total: t("total"), fourth: t("fourth"), fourthN: (n) => t("fourthN", { n }), legend: t("legendPdf"),
          made: t("made", { when: dhakaWhen(new Date(), bn) }),
        },
      }),
      { landscape: true },
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="subjects-class-${data.class.id}${filter.sectionId ? `-section-${filter.sectionId}` : ""}.pdf"`,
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
