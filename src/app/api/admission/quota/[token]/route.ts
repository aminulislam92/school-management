// POST /api/admission/quota/<token> — the parent claims a quota (and names a twin's / a brother's
// or sister's application) from their copy (T10.5): fields `quota`, `twin`. No login: the token is
// the key. Until the class is chosen; the office checks the claim. Back to the copy with ?quota=<result>.
import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/site-origin";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { admissionOnline } from "@/server/admission/applications";
import { claimQuota } from "@/server/admission/quotas";

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return new NextResponse("Not found", { status: 404 });
  const { token } = await params;
  const back = (why: string) => NextResponse.redirect(`${siteOrigin(request)}/admission/a/${encodeURIComponent(token)}?quota=${why}#quota`, 303);
  if (!(await admissionOnline(school.id, new Date()))) return back("closed");
  const form = await request.formData().catch(() => null);
  const r = await claimQuota(forSchool(school.id), school.id, token, { quota: String(form?.get("quota") ?? "").slice(0, 30), twin: String(form?.get("twin") ?? "").slice(0, 30) });
  return back(r.ok ? "ok" : r.error);
}
