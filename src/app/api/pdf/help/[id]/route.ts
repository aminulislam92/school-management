// GET /api/pdf/help/7 — one of this school's help requests as a PDF record (T6.16), for its admins.
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { schoolHelp, toRecord } from "@/server/help/help";
import { helpPdfResponse } from "@/server/help/help-pdf";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "help.request")) return plain("Forbidden", 403);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return plain("Not found", 404);
  const r = await schoolHelp(forSchool(school.id), id); // another school's request is simply not found
  return r ? helpPdfResponse(toRecord(r)) : plain("Not found", 404);
}
