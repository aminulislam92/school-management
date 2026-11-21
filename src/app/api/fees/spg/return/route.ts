// GET|POST /api/fees/spg/return?t=<our tranId>&Mode=success|cancel|failed — the Sonali Payment
// Gateway sends the guardian back here after paying fees from the portal. Nothing it sends is
// trusted: finishFeeSpg asks SPG's verification API; only "paid" for our invoice and the exact
// amount makes a receipt (and its SMS). Unclear ones stay PENDING for the reconcile job. The
// guardian lands on /portal/fees?pay=<result>.
import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/site-origin";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { finishFeeSpg } from "@/server/fees/online";
import { feeLanding } from "@/server/fees/online-landing";

async function back(request: NextRequest) {
  const school = await getCurrentSchool();
  if (!school) return new NextResponse("Not found", { status: 404 });
  const q = request.nextUrl.searchParams;
  const form = request.method === "POST" ? await request.formData().catch(() => null) : null;
  const tranId = (q.get("t") ?? "").slice(0, 60);
  const mode = String(q.get("Mode") ?? form?.get("Mode") ?? q.get("mode") ?? "").toLowerCase().slice(0, 20);
  const origin = siteOrigin(request);
  if (!/^FEE\d+T[0-9A-F]+$/.test(tranId)) return NextResponse.redirect(`${origin}/portal/fees`, 303);
  const sdb = forSchool(school.id); // another school's tranId is simply not found here
  const r = await finishFeeSpg(sdb, school.id, tranId, mode);
  return NextResponse.redirect(`${origin}${await feeLanding(sdb, school, r, r?.waiting ? "unconfirmed" : mode === "cancel" ? "cancel" : "fail")}`, 303);
}

export const GET = back;
export const POST = back;
