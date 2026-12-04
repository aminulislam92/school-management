// Book labels to print (T16.8): the copies a request names (one book's, a list of accession
// numbers, or every copy not labelled yet), never withdrawn ones, in accession order, with what
// goes on the label: the school's name, the title (cut short), the shelf and subject, the
// accession number large and as a Code 128 barcode (the lending desk scans it). Printing marks
// them labelled. Always `sdb`; the caller checks library.manage.
import "server-only";
import { code128Svg } from "@/server/pdf/barcode";
import type { SchoolDb } from "@/server/db/school-db";
import { type LabelRequest, LABEL_LAYOUTS, MAX_LABELS } from "./label-layout";

const naturally = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export async function bookLabelsToPrint(sdb: SchoolDb, req: LabelRequest) {
  const w = req.which;
  const rows = await sdb.bookCopy.findMany({
    where: {
      status: { not: "WITHDRAWN" },
      ...("bookId" in w ? { bookId: w.bookId } : "accessions" in w ? { accessionNo: { in: w.accessions } } : {}),
      ...(req.onlyNew ? { labelledAt: null } : {}),
    },
    take: MAX_LABELS + 1,
    orderBy: { id: "asc" },
    select: { id: true, accessionNo: true, shelf: true, book: { select: { title: true, author: true, category: true } } },
  });
  const school = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true } });
  const l = LABEL_LAYOUTS[req.layout];
  const barcodeWidth = req.layout === "24" ? l.wMm - 8 : l.wMm - 4;
  const barcodeHeight = req.layout === "24" ? 9 : 5.5;
  const labels = rows
    .slice(0, MAX_LABELS)
    .sort((a, b) => naturally(a.accessionNo, b.accessionNo))
    .map((c) => ({
      id: c.id,
      accessionNo: c.accessionNo,
      title: c.book.title,
      author: c.book.author,
      shelf: c.shelf,
      category: c.book.category,
      barcodeSvg: code128Svg(c.accessionNo, { heightMm: barcodeHeight, maxWidthMm: barcodeWidth })?.svg ?? null,
    }));
  return { school, labels, more: rows.length > MAX_LABELS };
}
export type BookLabelPrint = Awaited<ReturnType<typeof bookLabelsToPrint>>;

/** After printing: these copies are labelled. */
export const markLabelled = (sdb: SchoolDb, ids: readonly number[], at = new Date()) =>
  ids.length ? sdb.bookCopy.updateMany({ where: { id: { in: [...ids] } }, data: { labelledAt: at } }) : Promise.resolve({ count: 0 });
