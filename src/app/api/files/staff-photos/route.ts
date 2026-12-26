// GET /api/files/staff-photos?for=<place>&q= — T18.11: the staff now working who have a profile photo,
// for "from a teacher's profile" at the website's head / president / committee member photo. Head
// first. Each photo is shown through a short-lived signed address (profile photos stay private;
// only the copy the admin places goes public). settings.manage (the website) and staff.manage (who may see profile photos, as in the file manager).
import { getCurrentSchool, getSchoolDb } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { isStaffPhotoTarget } from "@/server/files/image-rules";
import { staffPhotos } from "@/server/files/rework";
import { signedFileUrl } from "@/server/storage/signed-url";

const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return fail("notFound", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return fail("login", 401);
  const url = new URL(request.url);
  if (!isStaffPhotoTarget(url.searchParams.get("for") ?? "")) return fail("badRequest", 400);
  if (!can(user.roles, "settings.manage") || !can(user.roles, "staff.manage")) return fail("forbidden", 403);
  const { sdb } = await getSchoolDb();
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const list = await staffPhotos(sdb, q);
  return Response.json({
    ok: true,
    staff: list.map((s) => ({ id: s.id, nameBn: s.nameBn, nameEn: s.nameEn, designation: s.designation, head: s.rank === 0, photo: signedFileUrl(s.photoUrl) })),
  });
}
