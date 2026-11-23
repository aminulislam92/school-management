// GET /api/notifications — the bell's count and newest rows for whoever is logged in (T14.2),
// asked every minute while the page is in front. Only their own; no caching.
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { forSchool } from "@/server/db/school-db";
import { bellView } from "@/server/notifications/render";

export async function GET() {
  const school = await getCurrentSchool();
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!school || !user || user.mustChangePassword || user.schoolId !== school.id) return Response.json({ unread: 0, rows: [] }, { status: 401 });
  return Response.json(await bellView(forSchool(school.id), school.id, user), { headers: { "Cache-Control": "private, no-store" } });
}
