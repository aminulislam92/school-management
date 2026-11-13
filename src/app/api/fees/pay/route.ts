// POST /api/fees/pay (enrollmentId, amount, via) — a guardian pays fees online from the portal:
// start a try in the school's own SSLCommerz store or bKash merchant account and send them to the
// gateway's page (303). Only a guardian of that student, in a school whose plan has the portal and
// fees, not in view-only mode. Anything wrong sends them back to /portal/fees?pay=<why>.
import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/site-origin";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser, hasFeature, isReadOnly } from "@/server/auth/dal";
import { GATEWAY_METHODS, type GatewayMethod } from "@/server/admission/pay-schema";
import { forSchool } from "@/server/db/school-db";
import { startFeePayment } from "@/server/fees/online";
import { myChildren } from "@/server/portal/children";

export async function POST(request: NextRequest) {
  const school = await getCurrentSchool();
  if (!school) return new NextResponse("Not found", { status: 404 });
  const origin = siteOrigin(request);
  const back = (why: string) => NextResponse.redirect(`${origin}/portal/fees?pay=${why}`, 303);
  const user = await getCurrentUser();
  if (!user || user.schoolId !== school.id || user.mustChangePassword) return NextResponse.redirect(`${origin}/login`, 303);
  if (!user.roles.includes("GUARDIAN")) return back("notGuardian");
  if (!(await hasFeature(user, "portal")) || !(await hasFeature(user, "fees"))) return back("off");
  if (await isReadOnly(user)) return back("readOnly");

  const form = await request.formData().catch(() => null);
  const enrollmentId = Number(form?.get("enrollmentId"));
  const via = String(form?.get("via") ?? "") as GatewayMethod;
  const amount = String(form?.get("amount") ?? "");
  if (!Number.isInteger(enrollmentId) || enrollmentId <= 0 || !GATEWAY_METHODS.includes(via)) return back("off");
  const sdb = forSchool(school.id);
  // only one's own child's
  const e = await sdb.enrollment.findUnique({ where: { id: enrollmentId }, select: { studentId: true } });
  const kids = await myChildren(sdb, user);
  if (!e || !kids.some((k) => k.studentId === e.studentId)) return back("off");

  const r = await startFeePayment(
    sdb, school.id,
    { id: user.id, phone: user.phone ?? "", email: user.email || `fees@${new URL(origin).hostname}`, name: user.nameEn || user.nameBn || "" },
    enrollmentId, amount, via, origin,
  );
  return r.ok ? NextResponse.redirect(r.url, 303) : back(r.error);
}
