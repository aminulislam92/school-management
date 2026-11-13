// POST /api/admission/pay/<token> — "Pay online" on the parent's copy (T6.10): start a payment
// in the school's own SSLCommerz store or bKash merchant account (form field `via`) and send the
// parent to the gateway's page (303).
// Anything wrong sends them back to their copy with ?pay=<why>.
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { siteOrigin } from "@/lib/site-origin";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { admissionOnline } from "@/server/admission/applications";
import { GATEWAY_METHODS, type GatewayMethod } from "@/server/admission/pay-schema";
import { startGatewayPayment } from "@/server/admission/payments";

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return new NextResponse("Not found", { status: 404 });
  const { token } = await params;
  const origin = siteOrigin(request);
  const back = (why: string) => NextResponse.redirect(`${origin}/admission/a/${encodeURIComponent(token)}?pay=${why}`, 303);
  if (!(await admissionOnline(school.id, new Date()))) return back("off");
  const form = await request.formData().catch(() => null);
  const via = String(form?.get("via") ?? "SSLCOMMERZ") as GatewayMethod;
  if (!GATEWAY_METHODS.includes(via)) return back("off");
  const contact = await db.school.findUniqueOrThrow({ where: { id: school.id }, select: { email: true } });
  const r = await startGatewayPayment(forSchool(school.id), school.id, token, origin, { email: contact.email || `admission@${new URL(origin).hostname}` }, via);
  return r.ok ? NextResponse.redirect(r.url, 303) : back(r.error);
}
