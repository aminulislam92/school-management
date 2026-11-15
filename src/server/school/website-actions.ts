"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parsePeopleForm, savePeopleSettings } from "./site-people";
import { moveSlide, parseWebsiteForm, removeSlide, removeWebsiteImage, saveWebsite, setSlideCaption } from "./website";

export type WebsiteFormState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: boolean; at?: number };

const KEYS = ["theme", "tagline", "about", "foundedYear", "headName", "headTitle", "headMessage", "chairName", "chairTitle", "chairMessage", "officeHours", "mapQuery", "facebookUrl", "youtubeUrl", "showTeachers", "showStats"];

export async function saveWebsiteAction(_prev: WebsiteFormState, formData: FormData): Promise<WebsiteFormState> {
  const user = await assertPermission("settings.manage");
  const { school, sdb } = await getSchoolDb();
  const values = Object.fromEntries(KEYS.map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = parseWebsiteForm(formData);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors, values, at: Date.now() };
  }
  await saveWebsite(sdb, school.id, parsed.data, user.id);
  revalidatePath("/admin/settings/website");
  revalidatePath("/");
  return { saved: true, at: Date.now() };
}

/** Takes the head's / president's photo off the home page. */
export async function removeWebsiteImageAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const kind = formData.get("kind");
  const image = { siteHead: "head", siteChair: "chair" } as const;
  if (typeof kind !== "string" || !Object.hasOwn(image, kind)) return;
  const { school, sdb } = await getSchoolDb();
  await removeWebsiteImage(sdb, school.id, image[kind as keyof typeof image], user.id);
  revalidatePath("/admin/settings/website");
  revalidatePath("/");
}

// ── The slider's pictures (added through /api/files/upload, kind siteSlide) ──

const slideId = (formData: FormData) => {
  const id = Number(formData.get("id"));
  return Number.isInteger(id) && id > 0 ? id : null;
};
const refresh = () => {
  revalidatePath("/admin/settings/website");
  revalidatePath("/");
};

export async function removeSlideAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = slideId(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await removeSlide(sdb, school.id, id, user.id);
  refresh();
}

export async function moveSlideAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = slideId(formData);
  const step = formData.get("step") === "up" ? -1 : 1;
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await moveSlide(sdb, school.id, id, step, user.id);
  refresh();
}

export async function saveSlideCaptionAction(_prev: { saved?: boolean; at: number }, formData: FormData): Promise<{ saved?: boolean; at: number }> {
  const user = await assertPermission("settings.manage");
  const id = slideId(formData);
  if (!id) return { at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await setSlideCaption(sdb, school.id, id, String(formData.get("caption") ?? ""), user.id);
  refresh();
  return { saved: r.ok, at: Date.now() };
}

// ── Teachers and staff on the website (/admin/settings/website/people) ──

export async function savePeopleAction(_prev: { saved?: number; at: number }, formData: FormData): Promise<{ saved?: number; at: number }> {
  const user = await assertPermission("settings.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await savePeopleSettings(sdb, school.id, parsePeopleForm(formData), user.id);
  revalidatePath("/admin/settings/website/people");
  revalidatePath("/");
  revalidatePath("/teachers");
  return { saved: r.changed, at: Date.now() };
}
