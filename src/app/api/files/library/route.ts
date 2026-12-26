// GET /api/files/library?for=<place> — T18.7: the earlier pictures a website place may take
// ("from the library"): `q` searches, `page` pages (24 a page, newest first). `check=<key>` instead
// answers whether that picture is too small for the place ({ small }), to warn before placing it.
// Only the people who may upload to that place (its permission, as in /api/files/upload).
import { getCurrentSchool, getSchoolDb } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { isPickTarget } from "@/server/files/image-rules";
import { libraryPage, pickSource } from "@/server/files/rework";

const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return fail("notFound", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return fail("login", 401);
  const url = new URL(request.url);
  const target = url.searchParams.get("for") ?? "";
  if (!isPickTarget(target)) return fail("badRequest", 400);
  if (!can(user.roles, "settings.manage")) return fail("forbidden", 403); // every website place needs it
  const { sdb } = await getSchoolDb();

  const check = url.searchParams.get("check");
  if (check) {
    const r = await pickSource(sdb, school.id, check, target);
    return r.ok ? Response.json({ ok: true, small: r.small }) : fail(r.error, r.error === "notAllowed" ? 403 : 404);
  }
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const page = Number(url.searchParams.get("page")) || 1;
  const list = await libraryPage(sdb, target, q, page);
  return Response.json({ ok: true, ...list, files: list.files.map((f) => ({ key: f.key, kind: f.kind, bytes: f.bytes, url: f.url, at: f.createdAt.toISOString() })) });
}
