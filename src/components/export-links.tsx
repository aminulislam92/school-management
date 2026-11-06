// "Excel" and "PDF" buttons for a list (US-10.2): plain links to /api/export/<report>?<the
// page's own filters>, so the file always holds what the screen shows. The browser downloads it.
import { getTranslations } from "next-intl/server";
import { FileSpreadsheet, FileText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

type Props = {
  report: string; // a key of the REPORTS registry in src/app/api/export/[report]/route.ts
  query?: string; // "section=12&month=2026-11", without "?"
  idPrefix?: string; // ids for tests: `${idPrefix}-excel`, `${idPrefix}-pdf`
  pdf?: boolean; // false where the page has its own, better PDF (result sheets)
  excel?: boolean; // false where the page already has its own Excel button
};

export async function ExportLinks({ report, query = "", idPrefix = "export", pdf = true, excel = true }: Props) {
  const t = await getTranslations("exportFiles");
  const base = `/api/export/${report}${query ? `?${query}` : ""}`;
  const pdfHref = `${base}${query ? "&" : "?"}format=pdf`;
  return (
    <span className="inline-flex gap-2 print:hidden">
      {excel && (
        <a id={`${idPrefix}-excel`} href={base} className={buttonVariants({ variant: "outline", size: "sm" })} title={t("excelHint")} download>
          <FileSpreadsheet className="size-4" />
          Excel
        </a>
      )}
      {pdf && (
        <a id={`${idPrefix}-pdf`} href={pdfHref} className={buttonVariants({ variant: "outline", size: "sm" })} title={t("pdfHint")} download>
          <FileText className="size-4" />
          PDF
        </a>
      )}
    </span>
  );
}
