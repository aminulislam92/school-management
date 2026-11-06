// GET /api/export/students?classId=9&q=রহিম → an Excel file of that list;
// add &format=pdf for the same table as a PDF (US-10.2).
// A route handler (not a page) because it returns a file. Every check a page would
// do happens here too: this school's site, a logged-in user, the permission, and
// the row limits (a teacher gets only their own classes) inside the export itself.
import { getFormatter, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can, type Permission } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { expensesWorkbook } from "@/server/export/expenses";
import { attendanceMonthWorkbook, auditLogWorkbook, guardiansWorkbook, smsLogWorkbook, staffAttendanceWorkbook, staffWorkbook } from "@/server/export/lists";
import { feeCollectionWorkbook, feeDuesWorkbook, feeLateWorkbook } from "@/server/export/fees";
import { resultSheetWorkbook } from "@/server/export/results";
import { studentsWorkbook } from "@/server/export/students";
import { attachmentHeader, buildXlsx, XLSX_TYPE, type XlsxInput } from "@/server/export/xlsx";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { isWide, tableHtml } from "@/server/pdf/templates/table";

// One line per report: the permission it needs and how it is built. A build returns the
// table (title, lines, columns, rows) and a file name without extension, or null when what
// was asked for isn't there (or isn't this user's to see) → 404.
type Build = (...args: Parameters<typeof studentsWorkbook>) => Promise<{ table: XlsxInput; fileName: string } | null>;
const REPORTS = {
  students: { permission: "student.read", build: studentsWorkbook },
  "fee-collection": { permission: "report.finance", build: feeCollectionWorkbook },
  "fee-dues": { permission: "report.finance", build: feeDuesWorkbook },
  "fee-late": { permission: "report.finance", build: feeLateWorkbook },
  expenses: { permission: "expense.manage", build: expensesWorkbook },
  "result-sheet": { permission: "result.review", build: resultSheetWorkbook }, // ?batch=&list=&section= (row limits inside)
  guardians: { permission: "student.write", build: guardiansWorkbook },
  staff: { permission: "staff.manage", build: staffWorkbook },
  "attendance-month": { permission: "attendance.report", build: attendanceMonthWorkbook }, // ?section=&month= (own sections inside)
  "staff-attendance": { permission: "staff.manage", build: staffAttendanceWorkbook },
  "sms-log": { permission: "sms.send", build: smsLogWorkbook },
  "audit-log": { permission: "audit.read", build: auditLogWorkbook },
} satisfies Record<string, { permission: Permission; build: Build }>;

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: Promise<{ report: string }> }) {
  const { report } = await params;
  if (!Object.hasOwn(REPORTS, report)) return plain("Not found", 404);
  const { permission, build } = REPORTS[report as keyof typeof REPORTS];

  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, permission)) return plain("Forbidden", 403);

  const search = new URL(request.url).searchParams;
  const query = Object.fromEntries([...new Set(search.keys())].map((k) => [k, search.get(k) ?? ""]));
  const built = await build(forSchool(school.id), school, user, query);
  if (!built) return plain("Not found", 404);
  const { table, fileName } = built;

  if (query.format === "pdf") {
    // A PDF is drawn by a browser: a very long list would hold the PDF engine for minutes.
    const t = await getTranslations("exportFiles");
    if (table.rows.length > PDF_MAX_ROWS) return plain(t("tooManyForPdf", { n: table.rows.length, max: PDF_MAX_ROWS }), 413);
    const format = await getFormatter();
    try {
      const pdf = await htmlToPdf(
        tableHtml({
          table, fontCss: await pdfFontCss(),
          number: (n) => format.number(n, { maximumFractionDigits: 2 }),
          date: (d) => format.dateTime(d, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }),
        }),
        { landscape: isWide(table) },
      );
      return file(pdf, "application/pdf", `${fileName}.pdf`);
    } catch (e) {
      if (e instanceof PdfEngineError) return plain(`${t("noEngine")}\n\n${e.message}`, 503);
      throw e;
    }
  }
  return file(await buildXlsx(table), XLSX_TYPE, `${fileName}.xlsx`);
}

/** Rows one PDF may hold (about 100 pages). */
const PDF_MAX_ROWS = 3000;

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
