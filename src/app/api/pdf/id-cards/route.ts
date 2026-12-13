// GET /api/pdf/id-cards?studentId=7   — one student's card
// GET /api/pdf/id-cards?sectionId=12  — the whole section (this session, studying students)
// Each card's front right above its back, 5 cards on an A4 landscape page.
// Opens in the browser's PDF viewer, ready to print at 100%.
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { audit } from "@/server/audit";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { getPdfCredit } from "@/server/pdf/credit";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { cardLayoutOf, idCardsHtml } from "@/server/pdf/templates/id-cards";
import { idCardData, type IdCardWhich } from "@/server/students/id-cards";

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
  if (!can(user.roles, "certificate.print")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "certificates"); // the school's plan (T6.6)
  if (off) return off;

  const url = new URL(request.url);
  const layout = cardLayoutOf(url.searchParams.get("layout")); // "pvc": one face per card-sized page, for a PVC card printer
  const studentId = posInt(url.searchParams.get("studentId"));
  const sectionId = posInt(url.searchParams.get("sectionId"));
  const which: IdCardWhich | null = studentId ? { studentId } : sectionId ? { sectionId } : null;
  if (!which) return plain("Choose a student or a section", 400);

  const t = await getTranslations("idCard");
  const sdb = forSchool(school.id); // another school's student or section simply gives no cards
  // The school's own address, as the browser used it (request.url holds the server's
  // internal address). The proxy already matched this host to this school.
  const host = request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const data = await idCardData(sdb, which, (id) => `${proto}://${host}/admin/students/${id}`, host);
  if (data.cards.length === 0) return plain(t("none"), 404);

  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  try {
    const pdf = await htmlToPdf(
      idCardsHtml({
        layout,
        data,
        bn,
        fontCss: await pdfFontCss(),
        formatDate: (ymd) => format.dateTime(dateOnly(ymd), { dateStyle: "medium", timeZone: "UTC" }),
        formatNumber: (n) => format.number(n),
        credit: await getPdfCredit(), // in the back's bottom border, so not again in the page corner
        labels: {
          title: t("title"), studentId: t("studentId"), class: t("class"), section: t("section"), roll: t("roll"), group: t("group"),
          blood: t("blood"), session: t("session"), validUntil: t("validUntil"), untilClass: (c) => t("untilClass", { class: c }), headTeacher: t("headTeacher"), eiin: "EIIN",
          info: t("info"), dateOfBirth: t("dateOfBirth"), guardian: t("guardian"), mobile: t("mobile"), address: t("address"), ifFound: t("ifFound"), phone: t("phone"),
          relations: { FATHER: t("relations.FATHER"), MOTHER: t("relations.MOTHER"), OTHER: t("relations.OTHER") },
        },
      }),
      { landscape: layout === "sheet", credit: null },
    );
    await audit(sdb, {
      schoolId: school.id, userId: user.id, action: "PRINT", entity: "IdCard",
      entityId: "studentId" in which ? `student:${which.studentId}` : `section:${which.sectionId}`,
      after: { cards: data.cards.length },
    });
    const base = "studentId" in which ? `id-card-${data.cards[0].studentCode}` : `id-cards-${toDhakaYmd(new Date())}`;
    const name = layout === "pvc" ? `${base}-pvc` : base;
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
