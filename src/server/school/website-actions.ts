"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parsePeopleForm, savePeopleSettings } from "./site-people";
import { moveSlide, parseWebsiteForm, removeSlide, removeWebsiteImage, saveGoogleVerification, saveResultSearch, saveSignboardBorder, saveSliderSettings, saveWebsite, setSlideCaption } from "./website";
import { parseSliderForm } from "./slider-settings";
import { parseSignboardForm } from "./signboard";
import { parseVerification } from "./google-verification-rules";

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

export type SliderFormState = { error?: boolean; saved?: boolean; values?: { effect: string; seconds: string }; at?: number };

/** The slider's animation and time (slider-settings.ts). */
export async function saveSliderSettingsAction(_prev: SliderFormState, formData: FormData): Promise<SliderFormState> {
  const user = await assertPermission("settings.manage");
  const values = { effect: String(formData.get("effect") ?? ""), seconds: String(formData.get("seconds") ?? "") };
  const p = parseSliderForm(values.effect, values.seconds);
  if (!p.ok) return { error: true, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await saveSliderSettings(sdb, school.id, p.data, user.id);
  revalidatePath("/admin/settings/website");
  revalidatePath("/");
  return { saved: true, at: Date.now() };
}

export type ResultSearchFormState = { saved?: boolean; at?: number };

/** The website's result search switches (website.ts: saveResultSearch). A box not ticked = off. */
export async function saveResultSearchAction(_prev: ResultSearchFormState, formData: FormData): Promise<ResultSearchFormState> {
  const user = await assertPermission("settings.manage");
  const { school, sdb } = await getSchoolDb();
  const on = (k: string) => formData.get(k) === "on";
  await saveResultSearch(sdb, school.id, { showResults: on("showResults"), resultsNeedDob: on("resultsNeedDob"), resultsShowMarks: on("resultsShowMarks") }, user.id);
  revalidatePath("/admin/settings/website");
  revalidatePath("/");
  revalidatePath("/results");
  return { saved: true, at: Date.now() };
}

export type SignboardFormState = { error?: boolean; saved?: boolean; values?: { border: string }; at?: number };

/** The home page signboard's border (signboard.ts). */
export async function saveSignboardAction(_prev: SignboardFormState, formData: FormData): Promise<SignboardFormState> {
  const user = await assertPermission("settings.manage");
  const values = { border: String(formData.get("border") ?? "") };
  const border = parseSignboardForm(values.border);
  if (!border) return { error: true, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await saveSignboardBorder(sdb, school.id, border, user.id);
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

export type GoogleVerificationState = { error?: boolean; saved?: boolean; value?: string; at?: number };

/** Search Console's HTML tag code for a school on its own domain (T19.7): on the home page. */
export async function saveGoogleVerificationAction(_prev: GoogleVerificationState, formData: FormData): Promise<GoogleVerificationState> {
  const user = await assertPermission("settings.manage");
  const value = String(formData.get("code") ?? "").slice(0, 400);
  const r = parseVerification(value);
  if (!r.ok) return { error: true, value, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await saveGoogleVerification(sdb, school.id, r.code, user.id);
  revalidatePath("/admin/settings/website");
  revalidatePath("/");
  return { saved: true, value: r.code ?? "", at: Date.now() };
}
