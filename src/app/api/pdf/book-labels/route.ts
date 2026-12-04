// GET /api/pdf/book-labels?book=7                     — every copy of a book
// GET /api/pdf/book-labels?copies=101-150,160          — these accession numbers
// GET /api/pdf/book-labels?new=1                       — every copy not labelled yet
//     &new=1 (with book / copies: only the unlabelled), &layout=24|65 (the sticker sheet), &skip=N
// Book labels (T16.8): the accession number and its barcode on A4 sticker sheets, to print at 100%.
// Printing marks the copies labelled and is logged. library.manage and the plan's library module;
// another school's copies simply aren't found.
import { getLocale, getTranslations } from "next-intl/server";
import { toDhakaYmd } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { audit } from "@/server/audit";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { parseLabelRequest } from "@/server/library/label-layout";
import { bookLabelsToPrint, markLabelled } from "@/server/library/labels";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { bookLabelsHtml } from "@/server/pdf/templates/book-labels";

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
  const req = parseLabelRequest((k) => url.searchParams.get(k));
  const t = await getTranslations("bookLabels");
  if (!req) return plain(t("choose"), 400);
  const sdb = forSchool(school.id);
  const data = await bookLabelsToPrint(sdb, req);
  if (data.labels.length === 0) return plain(req.onlyNew ? t("noneNew") : t("none"), 404);

  try {
    const pdf = await htmlToPdf(bookLabelsHtml({ data, layout: req.layout, skip: req.skip, labels: { shelf: t("shelf") }, bn: (await getLocale()) === "bn", fontCss: await pdfFontCss() }));
    await markLabelled(sdb, data.labels.map((l) => l.id));
    const w = req.which;
    await audit(sdb, {
      schoolId: school.id, userId: user.id, action: "PRINT", entity: "BookCopy",
      entityId: "bookId" in w ? `book:${w.bookId}` : "accessions" in w ? `copies:${data.labels[0].accessionNo}-${data.labels.at(-1)!.accessionNo}` : "new",
      after: { labels: data.labels.length, onlyNew: req.onlyNew, layout: req.layout },
    });
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="book-labels-${toDhakaYmd(new Date())}.pdf"`,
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
