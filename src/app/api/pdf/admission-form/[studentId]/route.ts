// GET /api/pdf/admission-form/7 — one student's admission form (ভর্তি ফরম), A4: class, section,
// roll, group, the student, parents, guardians, addresses and every subject. Printed right after
// admitting (the "admitted" card) or later from the profile. Anyone who may open that student.
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly, dhakaWhen } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { barcodeText, code128Svg } from "@/server/pdf/barcode";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { admissionSheetHtml } from "@/server/pdf/templates/admission-sheet";
import { admissionSheetData } from "@/server/students/admission-sheet";
import { canSeeStudent } from "@/server/students/profile";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "student.read")) return plain("Forbidden", 403);
  const studentId = Number((await params).studentId);
  if (!Number.isInteger(studentId) || studentId <= 0) return plain("Not found", 404);
  const sdb = forSchool(school.id); // another school's student is simply not found
  if (!(await canSeeStudent(sdb, user, studentId))) return plain("Not found", 404);
  const data = await admissionSheetData(sdb, studentId);
  if (!data) return plain("Not found", 404);

  const t = await getTranslations("admissionSheet");
  const tf = await getTranslations("admissionForm");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  try {
    const pdf = await htmlToPdf(
      admissionSheetHtml({
        data,
        bn,
        fontCss: await pdfFontCss(),
        number: (n) => format.number(n, { useGrouping: false }),
        date: (ymd) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
        gender: (g) => tf(`genders.${g}`),
        religion: (r) => tf(`religions.${r}`),
        relation: (g) => (g.relation === "OTHER" && g.relationLabel ? g.relationLabel : tf(`relations.${g.relation}`)),
        // the student code as the ID card's barcode: a USB scanner types it into the student list or
        // the fee collection search, which finds this student
        barcodeSvg: code128Svg(barcodeText(data.student.studentCode), { heightMm: 10, maxWidthMm: 48 })?.svg ?? null,
        labels: {
          title: t("title"), session: t("session"), eiin: t("eiin"), phone: t("phone"), studentId: t("studentId"), class: t("class"), section: t("section"), roll: t("roll"),
          group: t("group"), admissionDate: t("admissionDate"), photo: t("photo"), studentPart: t("studentPart"), nameBn: t("nameBn"), nameEn: t("nameEn"),
          dateOfBirth: t("dateOfBirth"), birthRegNo: t("birthRegNo"), gender: t("gender"), religion: t("religion"), bloodGroup: t("bloodGroup"), previousSchool: t("previousSchool"),
          parentsPart: t("parentsPart"), father: t("father"), mother: t("mother"), name: t("name"), nameInEnglish: t("nameInEnglish"), mobile: t("mobile"), nid: t("nid"),
          occupation: t("occupation"), dead: t("dead"), guardiansPart: t("guardiansPart"), relation: t("relation"), primary: t("primary"), addressPart: t("addressPart"),
          present: t("present"), permanent: t("permanent"), subjectsPart: t("subjectsPart"), code: t("code"), subject: t("subject"), kind: t("kind"),
          kinds: { COMPULSORY: t("kinds.COMPULSORY"), RELIGION: t("kinds.RELIGION"), OPTIONAL: t("kinds.OPTIONAL"), FOURTH: t("kinds.FOURTH") },
          noSubjects: t("noSubjects"), declaration: t("declaration"), guardianSign: t("guardianSign"), teacherSign: t("teacherSign"), headSign: t("headSign"),
          printed: t("printed", { when: dhakaWhen(new Date(), bn) }),
        },
      }),
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="admission-form-${data.student.studentCode}.pdf"`,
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
