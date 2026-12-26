// GET /api/students/photos?classId=&sectionId=&sessionId=&…&size=board|asIs — T2.22: the students
// on the list (same filters as /admin/students) as one ZIP of JPGs, named by roll and name, for the
// board's registration. student.read; a teacher gets their own classes only (the list's scope).
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { attachmentHeader } from "@/server/export/xlsx";
import { plain } from "@/server/export/respond";
import { studentPhotoZip } from "@/server/students/photo-zip";
import { PHOTO_SIZES, type PhotoSize } from "@/server/students/photo-zip-rules";

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "student.read")) return plain("Forbidden", 403);
  const search = new URL(request.url).searchParams;
  const params = Object.fromEntries([...new Set(search.keys())].map((k) => [k, search.get(k) ?? ""]));
  const size: PhotoSize = (PHOTO_SIZES as readonly string[]).includes(params.size) ? (params.size as PhotoSize) : "board";
  const r = await studentPhotoZip(forSchool(school.id), school, user, params, size);
  if (!r.ok) return plain(r.error === "tooMany" ? "Too many students: pick a class first" : "No students", r.error === "tooMany" ? 413 : 404);
  return new Response(new Uint8Array(r.zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": attachmentHeader(r.fileName),
      "Content-Length": String(r.zip.length),
      "Cache-Control": "private, no-store", // personal data: never kept in a cache
      "X-Content-Type-Options": "nosniff",
    },
  });
}
