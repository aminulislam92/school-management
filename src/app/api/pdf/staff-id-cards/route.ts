// GET /api/pdf/staff-id-cards?staffId=7          — one teacher's / staff member's card
// GET /api/pdf/staff-id-cards?category=TEACHER   — every active teacher (STAFF: other staff, ALL: both)
// Each card's front right above its back, 5 cards on an A4 landscape page, like the students'
// (src/server/staff/id-cards.ts). The office only (staff.manage); the school's plan must have
// the certificates module, as for students' cards.
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { audit } from "@/server/audit";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { getPdfCredit } from "@/server/pdf/credit";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { staffIdCardsHtml } from "@/server/pdf/templates/staff-id-cards";
import { cardLayoutOf } from "@/server/pdf/templates/id-cards";
import { staffIdCardData, type StaffIdCardWhich } from "@/server/staff/id-cards";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "staff.manage")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "certificates");
  if (off) return off;

  const url = new URL(request.url);
  const layout = cardLayoutOf(url.searchParams.get("layout")); // "pvc": one face per card-sized page, for a PVC card printer
  const id = Number(url.searchParams.get("staffId"));
  const category = url.searchParams.get("category");
  const which: StaffIdCardWhich | null =
    Number.isInteger(id) && id > 0 ? { staffId: id } : category === "TEACHER" || category === "STAFF" || category === "ALL" ? { category } : null;
  if (!which) return plain("Choose a staff member or a group", 400);

  const t = await getTranslations("staffIdCard");
  const sdb = forSchool(school.id); // another school's staff simply gives no card
  const host = request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const data = await staffIdCardData(sdb, which, (staffId) => `${proto}://${host}/admin/staff/${staffId}`, host);
  if (data.cards.length === 0) return plain(t("none"), 404);

  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const today = toDhakaYmd(new Date());
  try {
    const pdf = await htmlToPdf(
      staffIdCardsHtml({
        layout,
        data,
        bn,
        today,
        fontCss: await pdfFontCss(),
        formatDate: (ymd) => format.dateTime(dateOnly(ymd), { dateStyle: "medium", timeZone: "UTC" }),
        credit: await getPdfCredit(),
        labels: {
          teacherTitle: t("teacherTitle"), staffTitle: t("staffTitle"), designation: t("designation"), cardNo: t("cardNo"), indexNo: t("indexNo"),
          subject: t("subject"), blood: t("blood"), joined: t("joined"), headTeacher: t("headTeacher"), issued: t("issued"), eiin: "EIIN",
          info: t("info"), dateOfBirth: t("dateOfBirth"), mobile: t("mobile"), emergency: t("emergency"), address: t("address"), ifFound: t("ifFound"), phone: t("phone"),
        },
      }),
      { landscape: layout === "sheet", credit: null },
    );
    await audit(sdb, {
      schoolId: school.id, userId: user.id, action: "PRINT", entity: "StaffIdCard",
      entityId: "staffId" in which ? `staff:${which.staffId}` : `group:${which.category}`,
      after: { cards: data.cards.length },
    });
    const base = "staffId" in which ? `id-card-${data.cards[0].cardNo}` : `staff-id-cards-${today}`;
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
    if (e instanceof PdfEngineError) return plain(`${t("noEngine")}\n\n${e.message}`, 503);
    throw e;
  }
}
