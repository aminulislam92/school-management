// GET /api/fees/bkash/callback?paymentID=…&status=success|failure|cancel — bKash sends the guardian
// back here after paying fees from the portal. The status in the address is never trusted:
// finishFeeBkash executes and checks from our server; only bKash's own "Completed" for our invoice
// and the exact amount makes a receipt. Then the receipt SMS, and the guardian lands on
// /portal/fees?pay=<result>.
import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/site-origin";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { finishFeeBkash } from "@/server/fees/online";
import { feeLanding } from "@/server/fees/online-landing";

export async function GET(request: NextRequest) {
  const school = await getCurrentSchool();
  if (!school) return new NextResponse("Not found", { status: 404 });
  const q = request.nextUrl.searchParams;
  const paymentID = (q.get("paymentID") ?? "").slice(0, 80);
  const status = (q.get("status") ?? "").slice(0, 20);
  const origin = siteOrigin(request);
  if (!paymentID) return NextResponse.redirect(`${origin}/portal/fees`, 303);
  const sdb = forSchool(school.id); // another school's paymentID is simply not found here
  const r = await finishFeeBkash(sdb, school.id, paymentID, status);
  return NextResponse.redirect(`${origin}${await feeLanding(sdb, school, r, status === "cancel" ? "cancel" : status === "success" ? "unconfirmed" : "fail")}`, 303);
}
