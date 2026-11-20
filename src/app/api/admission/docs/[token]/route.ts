// POST /api/admission/docs/<token> — the parent uploads one paper from their copy (T10.4):
// multipart `kind` + `file` (a photo or scan, or a PDF, up to 5 MB). No login: the token is the
// key; the file is checked by its content and kept private. Back to the copy with ?doc=<result>.
import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/site-origin";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { uploadDoc } from "@/server/admission/admission-docs";
import { DOC_MAX_BYTES } from "@/server/admission/admission-docs-schema";
import { admissionOnline } from "@/server/admission/applications";

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return new NextResponse("Not found", { status: 404 });
  const { token } = await params;
  const back = (why: string) => NextResponse.redirect(`${siteOrigin(request)}/admission/a/${encodeURIComponent(token)}?doc=${why}#docs`, 303);
  if (!(await admissionOnline(school.id, new Date()))) return back("closed");
  // a body far over the limit is refused before it is read
  if (Number(request.headers.get("content-length") ?? 0) > DOC_MAX_BYTES + 64 * 1024) return back("tooBig");
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return back("empty");
  if (file.size > DOC_MAX_BYTES) return back("tooBig");
  const r = await uploadDoc(forSchool(school.id), school.id, token, String(form?.get("kind") ?? ""), Buffer.from(await file.arrayBuffer()));
  return back(r.ok ? "ok" : r.error);
}
