// GET /api/files/schools/12/logo-ab12cd.png
// GET /api/files/schools/12/students/7-ab12cd.jpg?exp=...&sig=...
// A school's files are only served on that school's own site.
// The logo is public (login page, receipts). Everything else (signature, student
// photos) needs a login AND a signed address that a page handed out after checking
// the user may see it (see src/server/storage/signed-url.ts).
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { contentTypeFor, getFileStore, isSafeKey } from "@/server/storage";
import { checkFileSignature } from "@/server/storage/signed-url";

const PUBLIC_FILE = /^schools\/\d+\/logo-[a-f0-9]+\.png$/;
const notFound = () => new Response("Not found", { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join("/");
  if (!isSafeKey(key)) return notFound();

  const school = await getCurrentSchool();
  if (!school || !key.startsWith(`schools/${school.id}/`)) return notFound();

  const isPublic = PUBLIC_FILE.test(key);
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
      "Cache-Control": isPublic ? "public, max-age=31536000, immutable" : `private, max-age=${secondsLeft}`,
    },
  });
}
