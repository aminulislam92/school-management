// GET /admission/a/<token>/form — the parent's application as a PDF to keep or print (no login:
// the copy's secret link is the key, like the copy itself).
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { applicationSheetResponse } from "@/server/admission/application-sheet-pdf";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const school = await getCurrentSchool();
  const { token } = await params;
  if (!school || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return applicationSheetResponse(forSchool(school.id), { token });
}
