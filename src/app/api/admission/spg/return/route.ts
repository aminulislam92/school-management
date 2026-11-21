// GET|POST /api/admission/spg/return?t=<our tranId>&Mode=success|cancel|failed — the Sonali Payment
// Gateway sends the parent back here after paying the application or admission fee. Nothing in
// the address or the form is trusted: finishSpgPayment asks SPG's verification API, and only its
// "paid" for our invoice and the exact fee makes it VERIFIED. Unclear ones stay PENDING and the
// reconcile job (/api/cron/payment-reconcile) asks again. The parent lands on their copy.
import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/site-origin";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { finishSpgPayment } from "@/server/admission/payments";

async function back(request: NextRequest) {
  const school = await getCurrentSchool();
  if (!school) return new NextResponse("Not found", { status: 404 });
  const q = request.nextUrl.searchParams;
  const form = request.method === "POST" ? await request.formData().catch(() => null) : null;
  const tranId = (q.get("t") ?? "").slice(0, 60);
  const mode = String(q.get("Mode") ?? form?.get("Mode") ?? q.get("mode") ?? "").toLowerCase().slice(0, 20);
  if (!/^ADM\d+T[0-9A-F]+$/.test(tranId)) return NextResponse.redirect(`${siteOrigin(request)}/admission`, 303);
  // another school's tranId is simply not found here
  const r = await finishSpgPayment(forSchool(school.id), school.id, tranId, mode);
  if (!r) return NextResponse.redirect(`${siteOrigin(request)}/admission`, 303);
  const landed = r.paid ? "done" : r.waiting ? "unconfirmed" : mode === "cancel" ? "cancel" : "fail";
  return NextResponse.redirect(`${siteOrigin(request)}/admission/a/${r.token}?pay=${landed}`, 303);
}

export const GET = back;
export const POST = back;
