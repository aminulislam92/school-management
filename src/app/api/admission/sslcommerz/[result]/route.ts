// POST /api/admission/sslcommerz/<success|fail|cancel|ipn> — SSLCommerz sends the parent back
// here (and its server sends a notification to ipn) after an online fee payment (T6.10).
// Nothing posted here is trusted: a payment becomes VERIFIED only when the Order Validation
// API confirms it (finishGatewayPayment). The parent lands on their copy with ?pay=<result>.
import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/site-origin";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { closeGatewayPayment, finishGatewayPayment } from "@/server/admission/payments";

const RESULTS = ["success", "fail", "cancel", "ipn"] as const;

export async function POST(request: NextRequest, { params }: { params: Promise<{ result: string }> }) {
  const school = await getCurrentSchool();
  const { result } = await params;
  if (!school || !(RESULTS as readonly string[]).includes(result)) return new NextResponse("Not found", { status: 404 });
  const form = await request.formData().catch(() => null);
  const tranId = String(form?.get("tran_id") ?? "").slice(0, 60);
  const valId = String(form?.get("val_id") ?? "").slice(0, 60) || null;
  if (!tranId) return new NextResponse("Bad request", { status: 400 });
  const sdb = forSchool(school.id); // another school's tran_id is simply not found

  let token: string | null = null;
  let landed = result;
  if (result === "success" || result === "ipn") {
    const r = await finishGatewayPayment(sdb, school.id, tranId, valId);
    token = r?.token ?? null;
    landed = r?.paid ? "done" : "unconfirmed";
  } else {
    token = await closeGatewayPayment(sdb, tranId, result === "cancel" ? "cancelled" : "failed");
  }
  if (result === "ipn") return new NextResponse(token ? "OK" : "Unknown", { status: token ? 200 : 404 });
  if (!token) return NextResponse.redirect(`${siteOrigin(request)}/admission`, 303);
  return NextResponse.redirect(`${siteOrigin(request)}/admission/a/${token}?pay=${landed}`, 303);
}
