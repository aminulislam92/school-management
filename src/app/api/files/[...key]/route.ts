// GET /api/files/schools/12/logo-ab12cd.png
// GET /api/files/schools/12/students/7-ab12cd.jpg?exp=...&sig=...
// A school's files are only served on that school's own site.
// The logo is public (login page, receipts). Everything else (signature, student
// photos) needs a login AND a signed address that a page handed out after checking
// the user may see it (see src/server/storage/signed-url.ts).
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { contentTypeFor, getFileStore, isSafeKey } from "@/server/storage";
import { isPublicNoticeFile } from "@/server/school/website";
import { isPublicStaffPhoto } from "@/server/school/site-people";
import { checkFileSignature } from "@/server/storage/signed-url";
import { isTrashed } from "@/server/files/trash";

// the logo, and the public home page's slider pictures (site-slide; site-banner: the single banner
// from before the slider, now its first picture), the head's and president's photos and the
// committee members', the gallery's photos and their thumbnails, the facilities' pictures (T6.8),
// the pop-ups' pictures (T20.1), the gallery videos' covers (T26.3)
// (T18.0: new pictures are WebP; older ones keep their .png / .jpg until converted)
const PUBLIC_FILE = /^schools\/\d+\/(logo-[a-f0-9]+\.(?:png|webp)|site-(banner|slide|head|chair|member|gallery|thumb|facility|popup|video)-[a-f0-9]+\.(?:jpg|webp))$/;
const notFound = () => new Response("Not found", { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join("/");
  if (!isSafeKey(key)) return notFound();

  const school = await getCurrentSchool();
  if (!school || !key.startsWith(`schools/${school.id}/`)) return notFound();

  // A notice's PDF is public too while the notice is on the home page (T6.8).
  // So is the photo of a teacher or staff member the school shows on its website with the photo ticked.
  const isPublic =
    PUBLIC_FILE.test(key) ||
    (/\/notices\//.test(key) && (await isPublicNoticeFile(school.id, key))) ||
    (/\/staff\//.test(key) && (await isPublicStaffPhoto(school.id, key)));
  // T18.4: a file in the trash is no longer on the website (only a signed address, from the trash page, shows it).
  if (isPublic && (await isTrashed(key))) return notFound();
  let secondsLeft = 0;
  if (!isPublic) {
    // Don't even say it exists: a wrong or old link looks the same as a missing file.
    const query = new URL(request.url).searchParams;
    const left = checkFileSignature(key, query.get("exp"), query.get("sig"));
    if (left === null || !(await getCurrentUser())) return notFound();
    secondsLeft = left;
  }

  const body = await getFileStore().get(key);
  if (!body) return notFound();

  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": contentTypeFor(key),
      "Content-Length": String(body.length),
      "X-Content-Type-Options": "nosniff",
      // File names are random and never reused, so browsers can keep them;
      // a private file only as long as its address works.
      // a public notice's PDF or a staff photo can be taken off the website: no long cache for those
      "Cache-Control": isPublic ? (key.includes("/notices/") || key.includes("/staff/") ? "public, max-age=300" : "public, max-age=31536000, immutable") : `private, max-age=${secondsLeft}`,
    },
  });
}
