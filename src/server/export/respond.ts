// One table → the file the browser downloads (US-10.2): Excel, or with `format=pdf` the same
// table as a PDF (src/server/pdf/templates/table.ts). Shared by the school's export route
// (/api/export/[report]) and the super admin's (/api/super/export/[report]).
import "server-only";
import { getFormatter, getTranslations } from "next-intl/server";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { isWide, tableHtml } from "@/server/pdf/templates/table";
import { attachmentHeader, buildXlsx, XLSX_TYPE, type XlsxInput } from "./xlsx";

/** Rows one PDF may hold (about 100 pages). */
export const PDF_MAX_ROWS = 3000;

export const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

function file(buffer: Buffer, type: string, fileName: string) {
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": attachmentHeader(fileName),
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, no-store", // personal data: never keep a copy in a cache
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** `fileName` without extension. */
export async function tableFile(table: XlsxInput, fileName: string, format: string | undefined): Promise<Response> {
  if (format !== "pdf") return file(await buildXlsx(table), XLSX_TYPE, `${fileName}.xlsx`);
  // A PDF is drawn by a browser: a very long list would hold the PDF engine for minutes.
  const t = await getTranslations("exportFiles");
  if (table.rows.length > PDF_MAX_ROWS) return plain(t("tooManyForPdf", { n: table.rows.length, max: PDF_MAX_ROWS }), 413);
  const fmt = await getFormatter();
  try {
    const pdf = await htmlToPdf(
      tableHtml({
        table, fontCss: await pdfFontCss(),
        number: (n) => fmt.number(n, { maximumFractionDigits: 2 }),
        date: (d) => fmt.dateTime(d, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }),
      }),
      { landscape: isWide(table) },
    );
    return file(pdf, "application/pdf", `${fileName}.pdf`);
  } catch (e) {
    if (e instanceof PdfEngineError) return plain(`${t("noEngine")}\n\n${e.message}`, 503);
    throw e;
  }
}
