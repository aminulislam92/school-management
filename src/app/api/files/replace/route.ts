// POST /api/files/replace — T18.8: a new picture for a file in the file manager (multipart: `key` +
// `file`). Every place that used the old picture gets the new one, cut to that kind's size; the old
// file goes to the trash (30 days). Needs file.manage and that kind (file-access.ts); a view-only
// school saves nothing; a full storage takes nothing new (as an upload).
import { revalidatePath, revalidateTag } from "next/cache";
import { getCurrentSchool, getSchoolDb } from "@/lib/tenant";
import { getCurrentUser, isReadOnly } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { visibleKinds } from "@/server/files/file-access";
import type { FileKind } from "@/server/files/file-kinds";
import { mayUpload } from "@/server/files/quota";
import { replaceFile } from "@/server/files/rework";
import { schoolFeatures } from "@/server/school/plan-access";
import { popupTag } from "@/server/school/site-popup";
import { MAX_UPLOAD_BYTES } from "@/server/storage/images";

const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return fail("forbidden", 403);
  const school = await getCurrentSchool();
  if (!school) return fail("notFound", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return fail("login", 401);
  if (!can(user.roles, "file.manage")) return fail("forbidden", 403);
  if (await isReadOnly(user)) return fail("readOnly", 423);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 64 * 1024) return fail("tooBig", 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("badRequest", 400);
  }
  const key = String(form.get("key") ?? "");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("noFile", 400);
  if (file.size > MAX_UPLOAD_BYTES) return fail("tooBig", 413);

  const { sdb } = await getSchoolDb();
  const row = key ? await sdb.storedFile.findFirst({ where: { key, deletedAt: null }, select: { kind: true } }) : null;
  if (!row || !visibleKinds(user.roles, await schoolFeatures(school.id)).includes(row.kind as FileKind)) return fail("notFound", 404);
  if (!(await mayUpload(sdb))) return fail("storageFull", 413);

  const r = await replaceFile(sdb, school.id, key, Buffer.from(await file.arrayBuffer()), user.id);
  if (!r.ok) return fail(r.error, r.error === "notFound" ? 404 : 400);
  revalidateTag(popupTag(school.id), { expire: 0 }); // a pop-up's picture may have changed (T20)
  revalidatePath("/", "layout"); // the pages that show it (the website too)
  return Response.json({ ok: true, places: r.places });
}
