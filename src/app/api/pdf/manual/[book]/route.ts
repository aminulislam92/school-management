// GET /api/pdf/manual/office — one book of the user manual as a PDF (T24.8), to print and keep beside
// the computer. Only a book the logged-in user may read (books.ts: their own; the admin every staff
// book); the guardian's and student's from the portal, the super admin's on the main site.
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { booksFor, isBook } from "@/server/manual/books";
import { bookChapters } from "@/server/manual/manual";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { manualBookHtml } from "@/server/pdf/templates/manual-book";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ book: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  const { book } = await params;
  if (!isBook(book) || !booksFor(user.roles).includes(book)) return plain("Not found", 404);
  const chapters = bookChapters(book);
  if (!chapters.length) return plain("Not found", 404);
  const [t, format, locale, school] = await Promise.all([getTranslations("manual"), getFormatter(), getLocale(), getCurrentSchool()]);
  try {
    const pdf = await htmlToPdf(
      manualBookHtml({
        name: t(`books.${book}.name`),
        about: t(`books.${book}.about`),
        school: school ? (locale === "bn" ? school.nameBn : school.nameEn) : null,
        chapters: chapters.map((c) => ({ title: c.title, blocks: c.blocks })),
        fontCss: await pdfFontCss(),
        labels: { contents: t("pdfContents"), printedAt: t("pdfPrinted") },
        printedOn: format.dateTime(new Date(), { dateStyle: "long", timeZone: "Asia/Dhaka" }),
        bn: true, // the chapters are written in Bangla (src/content/manual/bn)
      }),
    );
    return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="manual-${book}.pdf"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof PdfEngineError) return plain(e.message, 503);
    throw e;
  }
}
