// POST /api/fees/sslcommerz/<success|fail|cancel|ipn> — SSLCommerz sends the guardian back here
// (and its server a notification to ipn) after paying fees from the portal. Nothing posted is
// trusted: only its Order Validation API makes a receipt (finishFeeSsl). The guardian lands on
// /portal/fees?pay=<result>; the notification gets OK.
import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/site-origin";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { closeFeeTry, finishFeeSsl } from "@/server/fees/online";
import { feeLanding } from "@/server/fees/online-landing";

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

  const r = result === "success" || result === "ipn" ? await finishFeeSsl(sdb, school.id, tranId, valId) : await closeFeeTry(sdb, tranId, result === "cancel" ? "cancelled" : "failed");
  const to = await feeLanding(sdb, school, r, result === "success" ? "unconfirmed" : result);
  if (result === "ipn") return new NextResponse(r ? "OK" : "Unknown", { status: r ? 200 : 404 });
  return NextResponse.redirect(`${siteOrigin(request)}${to}`, 303);
}
