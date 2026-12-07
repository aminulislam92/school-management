"use server";
// The file manager's buttons (T18.4): to the trash, back from it, delete for good now. Each needs
// file.manage and the file's own kind (file-access.ts); a view-only school saves nothing
// (assertPermission). The page comes back with a note (?done=…) — the row it was on is gone.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { schoolFeatures } from "@/server/school/plan-access";
import { visibleKinds } from "./file-access";
import type { FileKind } from "./file-kinds";
import { purgeFile, restoreFile, trashFile } from "./trash";

/** The signed-in person, the school, and the file — if they may touch this kind. */
async function allowed(formData: FormData, trashed: boolean) {
  const user = await assertPermission("file.manage");
  const { school, sdb } = await getSchoolDb();
  const key = String(formData.get("key") ?? "");
  const file = key ? await sdb.storedFile.findFirst({ where: { key, deletedAt: trashed ? { not: null } : null }, select: { kind: true } }) : null;
  const ok = file !== null && visibleKinds(user.roles, await schoolFeatures(school.id)).includes(file.kind as FileKind);
  return { user, school, sdb, key, ok };
}

/** Back to the list the button was on (only a file manager page), with a note. */
function back(formData: FormData, fallback: string, done: string): never {
  const raw = String(formData.get("back") ?? "");
  const to = /^\/admin\/files(\/trash)?(\?[\w%=&.+-]*)?$/.test(raw) ? raw : fallback;
  const url = new URL(to, "http://x");
  url.searchParams.set("done", done);
  revalidatePath("/", "layout"); // the pages that showed the file (the website too)
  redirect(`${url.pathname}${url.search}`);
}

export async function trashFileAction(formData: FormData) {
  const { user, school, sdb, key, ok } = await allowed(formData, false);
  const r = ok ? await trashFile(sdb, school.id, key, user.id) : { ok: false };
  back(formData, "/admin/files", r.ok ? "trashed" : "notFound");
}

export async function restoreFileAction(formData: FormData) {
  const { user, school, sdb, key, ok } = await allowed(formData, true);
  const r = ok ? await restoreFile(sdb, school.id, key, user.id) : null;
  back(formData, "/admin/files/trash", !r?.ok ? "notFound" : r.places === 0 ? "restoredUnused" : r.placed === r.places ? "restored" : r.placed === 0 ? "restoredUnused" : "restoredSome");
}

export async function purgeFileAction(formData: FormData) {
  const { user, school, sdb, key, ok } = await allowed(formData, true);
  const r = ok ? await purgeFile(sdb, school.id, key, user.id) : { ok: false };
  back(formData, "/admin/files/trash", r.ok ? "purged" : "notFound");
}
