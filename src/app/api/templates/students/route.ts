// GET /api/templates/students?format=xlsx|csv — the empty list a school fills in to bring its
// students in (/admin/students/import). Staff who admit students.
import { getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { attachmentHeader, XLSX_TYPE } from "@/server/export/xlsx";
import { importTemplateCsv, importTemplateXlsx } from "@/server/students/import-template";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "student.write")) return plain("Forbidden", 403);
  const bn = (await getLocale()) === "bn";
  const csv = new URL(request.url).searchParams.get("format") === "csv";
  const t = await getTranslations("studentImport");
  const body = csv ? importTemplateCsv(bn) : await importTemplateXlsx(forSchool(school.id), bn, t.raw("howTo") as string[]);
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": csv ? "text/csv; charset=utf-8" : XLSX_TYPE,
      "Content-Disposition": attachmentHeader(`students-list.${csv ? "csv" : "xlsx"}`),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
