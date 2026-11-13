// GET /api/admission/bkash/callback?paymentID=…&status=success|failure|cancel — bKash sends the
// parent back here after an online fee payment (T6.10). The status in the address is never
// trusted: finishBkashPayment executes the payment from our server (and asks its status) and
// only bKash's own "Completed" for our invoice and amount makes it VERIFIED. The parent lands
// on their copy with ?pay=<result>.
import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/site-origin";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { finishBkashPayment } from "@/server/admission/payments";

export async function GET(request: NextRequest) {
  const school = await getCurrentSchool();
  if (!school) return new NextResponse("Not found", { status: 404 });
  const q = request.nextUrl.searchParams;
  const paymentID = (q.get("paymentID") ?? "").slice(0, 80);
  const status = (q.get("status") ?? "").slice(0, 20);
  if (!paymentID) return NextResponse.redirect(`${siteOrigin(request)}/admission`, 303);
  // another school's paymentID is simply not found here
  const r = await finishBkashPayment(forSchool(school.id), school.id, paymentID, status);
  if (!r) return NextResponse.redirect(`${siteOrigin(request)}/admission`, 303);
  const landed = r.paid ? "done" : status === "cancel" ? "cancel" : status === "success" ? "unconfirmed" : "fail";
  return NextResponse.redirect(`${siteOrigin(request)}/admission/a/${r.token}?pay=${landed}`, 303);
}
