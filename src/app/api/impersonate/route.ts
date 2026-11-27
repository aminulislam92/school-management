// GET /api/impersonate?t=… on a school's site — the super admin arrives from the main site (T6.17):
// the one-time token becomes a session as one of this school's admins (an hour at most), then the
// panel opens. A used, late or other school's token: back to the login page.
import { redirect } from "next/navigation";
import { getCurrentSchool } from "@/lib/tenant";
import { createSession } from "@/server/auth/dal";
import { redeemImpersonation } from "@/server/super/impersonate";

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const session = school && token ? await redeemImpersonation(token, school.id) : null;
  if (!session) redirect("/login");
  await createSession(session);
  redirect("/admin");
}
