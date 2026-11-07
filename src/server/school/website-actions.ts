"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parseWebsiteForm, removeWebsiteImage, saveWebsite } from "./website";

export type WebsiteFormState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: boolean; at?: number };

const KEYS = ["theme", "tagline", "about", "foundedYear", "headName", "headTitle", "headMessage", "showTeachers", "showStats"];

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

/** Takes the banner or the head's photo off the home page. */
export async function removeWebsiteImageAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const kind = formData.get("kind");
  if (kind !== "siteBanner" && kind !== "siteHead") return;
  const { school, sdb } = await getSchoolDb();
  await removeWebsiteImage(sdb, school.id, kind === "siteBanner" ? "banner" : "head", user.id);
  revalidatePath("/admin/settings/website");
  revalidatePath("/");
}
