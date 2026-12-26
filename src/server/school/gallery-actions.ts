"use server";

// /admin/settings/website/gallery — photos (added through /api/files/upload, kind sitePhoto) and
// videos: YouTube or Facebook links (T26.3); a video's cover goes up through /api/files/upload,
// kind siteVideo.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { addVideo, removePhoto, removeVideo, removeVideoCover, updatePhoto } from "./gallery";
import { parsePhotoMeta, parseVideoForm } from "./gallery-schema";

export type GalleryFormState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: boolean; at: number };

const refresh = () => {
  revalidatePath("/admin/settings/website/gallery");
  revalidatePath("/");
  revalidatePath("/gallery");
};
const idOf = (f: FormData) => {
  const id = Number(f.get("id"));
  return Number.isInteger(id) && id > 0 ? id : null;
};
const issues = (list: { path: PropertyKey[]; message: string }[]) => {
  const errors: Record<string, string> = {};
  for (const i of list) errors[String(i.path[0])] ??= i.message;
  return errors;
};

export async function addVideoAction(_prev: GalleryFormState, formData: FormData): Promise<GalleryFormState> {
  const user = await assertPermission("settings.manage");
  const values = Object.fromEntries(["link", "title", "takenOn", "vertical"].map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = parseVideoForm(formData);
  if (!parsed.success) return { errors: issues(parsed.error.issues), values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await addVideo(sdb, school.id, parsed.data, user.id);
  if (!r.ok) return { errors: { link: r.error }, values, at: Date.now() };
  refresh();
  return { saved: true, at: Date.now() };
}

export async function removeVideoAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await removeVideo(sdb, school.id, id, user.id);
  refresh();
}

export async function removeVideoCoverAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await removeVideoCover(sdb, school.id, id, user.id);
  refresh();
}

export async function savePhotoAction(_prev: GalleryFormState, formData: FormData): Promise<GalleryFormState> {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  const parsed = parsePhotoMeta(formData);
  if (!id) return { at: Date.now() };
  if (!parsed.success) return { errors: issues(parsed.error.issues), at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await updatePhoto(sdb, school.id, id, parsed.data, user.id);
  refresh();
  return { saved: true, at: Date.now() };
}

export async function removePhotoAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await removePhoto(sdb, school.id, id, user.id);
  refresh();
}
