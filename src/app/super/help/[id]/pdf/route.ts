// GET /super/help/7/pdf — any school's help request as a PDF record (T6.16), for the super admin.
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { anyHelp, toRecord } from "@/server/help/help";
import { helpPdfResponse } from "@/server/help/help-pdf";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "super.manage")) return plain("Forbidden", 403);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return plain("Not found", 404);
  const r = await anyHelp(id);
  return r ? helpPdfResponse(toRecord(r)) : plain("Not found", 404);
}
