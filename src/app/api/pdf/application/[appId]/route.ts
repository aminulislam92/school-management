// GET /api/pdf/application/12 — one online application as the printed form (A4), for the
// admission office (the same file the parent downloads from their copy).
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { applicationSheetResponse } from "@/server/admission/application-sheet-pdf";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ appId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "admission.manage")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "admission"); // the school's plan (T6.6)
  if (off) return off;
  const id = Number((await params).appId);
  if (!Number.isInteger(id) || id <= 0) return plain("Not found", 404);
  return applicationSheetResponse(forSchool(school.id), { id }); // another school's application is simply not found
}
