// GET /api/pdf/library-cards?card=7                    — one card
// GET /api/pdf/library-cards?scope=section:12[&new=1]   — a section's active cards (&new=1: only
//     those not printed since they were given or renewed); scope=class:3 a class, scope=staff all staff
// Library cards (T16.4), ten on an A4 page, to print at 100%. Printing marks them printed and is
// logged. library.manage and the plan's library module; another school's cards simply aren't found.
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { audit } from "@/server/audit";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { libraryCardsToPrint, markPrinted, printWhich } from "@/server/library/card-print";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { libraryCardsHtml } from "@/server/pdf/templates/library-cards";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "library.manage")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "library");
  if (off) return off;

  const url = new URL(request.url);
  const which = printWhich(url.searchParams.get("card"), url.searchParams.get("scope"));
  if (!which) return plain("Choose a card, a section, a class or the staff", 400);
  const onlyNew = url.searchParams.get("new") === "1";
  const t = await getTranslations("libraryCardPdf");
  const sdb = forSchool(school.id);
  const data = await libraryCardsToPrint(sdb, which, onlyNew);
  if (data.cards.length === 0) return plain(onlyNew ? t("noneNew") : t("none"), 404);

  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  try {
    const pdf = await htmlToPdf(
      libraryCardsHtml({
        data,
        bn,
        fontCss: await pdfFontCss(),
        formatDate: (ymd) => format.dateTime(dateOnly(ymd), { dateStyle: "medium", timeZone: "UTC" }),
        formatNumber: (n) => format.number(n),
        labels: {
          title: t("title"), cardNo: t("cardNo"), validUntil: t("validUntil"), studentId: t("studentId"),
          classLine: (cls, section, roll) => t("classLine", { cls, section, roll }), staff: t("staff"), newCopy: t("newCopy"), reprint: t("reprint"), eiin: "EIIN",
        },
      }),
    );
    await markPrinted(sdb, data.cards.map((c) => c.id));
    await audit(sdb, {
      schoolId: school.id, userId: user.id, action: "PRINT", entity: "LibraryCard",
      entityId: "cardId" in which ? data.cards[0].number : "staff" in which ? "staff" : "sectionId" in which ? `section:${which.sectionId}` : `class:${which.classId}`,
      after: { cards: data.cards.length, onlyNew },
    });
    const name = "cardId" in which ? data.cards[0].number : `library-cards-${toDhakaYmd(new Date())}`;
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
