"use server";
// The file manager's buttons (T18.4): to the trash, back from it, delete for good now. Each needs
// file.manage and the file's own kind (file-access.ts); a view-only school saves nothing
// (assertPermission). The page comes back with a note (?done=…) — the row it was on is gone.
// The *FilesAction ones take many keys at once (the ticked rows, at most one page).
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { schoolFeatures } from "@/server/school/plan-access";
import { FILES_PAGE_SIZE, visibleKinds } from "./file-access";
import type { FileKind } from "./file-kinds";
import { popupTag } from "@/server/school/site-popup";
import { purgeFile, purgeMany, restoreFile, restoreMany, trashFile, trashMany } from "./trash";

/** The signed-in person, the school, and the file — if they may touch this kind. */
async function allowed(formData: FormData, trashed: boolean) {
  const user = await assertPermission("file.manage");
  const { school, sdb } = await getSchoolDb();
  const key = String(formData.get("key") ?? "");
  const file = key ? await sdb.storedFile.findFirst({ where: { key, deletedAt: trashed ? { not: null } : null }, select: { kind: true } }) : null;
  const ok = file !== null && visibleKinds(user.roles, await schoolFeatures(school.id)).includes(file.kind as FileKind);
  return { user, school, sdb, key, ok };
}

/** The ticked files this person may touch (each kind checked; at most one page of them). */
async function allowedMany(formData: FormData, trashed: boolean) {
  const user = await assertPermission("file.manage");
  const { school, sdb } = await getSchoolDb();
  const asked = [...new Set(formData.getAll("key").map(String).filter(Boolean))].slice(0, FILES_PAGE_SIZE);
  const visible = visibleKinds(user.roles, await schoolFeatures(school.id));
  const files = asked.length ? await sdb.storedFile.findMany({ where: { key: { in: asked }, deletedAt: trashed ? { not: null } : null, kind: { in: visible } }, select: { key: true } }) : [];
  return { user, school, sdb, keys: files.map((f) => f.key) };
}

/** Back to the list the button was on (only a file manager page), with a note. */
function back(formData: FormData, fallback: string, done: string, counts: Record<string, number> = {}): never {
  const raw = String(formData.get("back") ?? "");
  const to = /^\/admin\/files(\/trash)?(\?[\w%=&.+-]*)?$/.test(raw) ? raw : fallback;
  const url = new URL(to, "http://x");
  for (const k of ["done", "n", "u"]) url.searchParams.delete(k);
  url.searchParams.set("done", done);
  for (const [k, v] of Object.entries(counts)) url.searchParams.set(k, String(v));
  revalidatePath("/", "layout"); // the pages that showed the file (the website too)
  redirect(`${url.pathname}${url.search}`);
}

export async function trashFileAction(formData: FormData) {
  const { user, school, sdb, key, ok } = await allowed(formData, false);
  const r = ok ? await trashFile(sdb, school.id, key, user.id) : { ok: false };
  updateTag(popupTag(school.id)); // a pop-up's picture may have moved (T20)

  back(formData, "/admin/files", r.ok ? "trashed" : "notFound");
}

export async function restoreFileAction(formData: FormData) {
  const { user, school, sdb, key, ok } = await allowed(formData, true);
  const r = ok ? await restoreFile(sdb, school.id, key, user.id) : null;
  updateTag(popupTag(school.id)); // a pop-up's picture may have moved (T20)

  back(formData, "/admin/files/trash", !r?.ok ? "notFound" : r.places === 0 ? "restoredUnused" : r.placed === r.places ? "restored" : r.placed === 0 ? "restoredUnused" : "restoredSome");
}

export async function purgeFileAction(formData: FormData) {
  const { user, school, sdb, key, ok } = await allowed(formData, true);
  const r = ok ? await purgeFile(sdb, school.id, key, user.id) : { ok: false };
  updateTag(popupTag(school.id)); // a pop-up's picture may have moved (T20)

  back(formData, "/admin/files/trash", r.ok ? "purged" : "notFound");
}

/** Many to the trash: each like one (a gallery pair counted once). */
export async function trashFilesAction(formData: FormData) {
  const { user, school, sdb, keys } = await allowedMany(formData, false);
  const n = await trashMany(sdb, school.id, keys, user.id);
  updateTag(popupTag(school.id)); // a pop-up's picture may have moved (T20)

  back(formData, "/admin/files", n ? "trashedMany" : "notFound", { n });
}

/** Many back: how many returned, and how many of them as unused files (their place was taken). */
export async function restoreFilesAction(formData: FormData) {
  const { user, school, sdb, keys } = await allowedMany(formData, true);
  const r = await restoreMany(sdb, school.id, keys, user.id);
  updateTag(popupTag(school.id)); // a pop-up's picture may have moved (T20)

  back(formData, "/admin/files/trash", r.n ? "restoredMany" : "notFound", { n: r.n, u: r.unused });
}

/** Many deleted for good now. */
export async function purgeFilesAction(formData: FormData) {
  const { user, school, sdb, keys } = await allowedMany(formData, true);
  const n = await purgeMany(sdb, school.id, keys, user.id);
  updateTag(popupTag(school.id)); // a pop-up's picture may have moved (T20)

  back(formData, "/admin/files/trash", n ? "purgedMany" : "notFound", { n });
}
