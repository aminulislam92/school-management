"use server";

// /admin/settings/website/popups — the website's pop-up messages (the picture goes through
// /api/files/upload, kind sitePopup). settings.manage; a view-only school saves nothing.
import { revalidatePath, updateTag } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parsePopupForm, POPUP_FIELDS } from "./popup-rules";
import { addPopup, movePopup, removePopup, removePopupImage, setPopupActive, updatePopup } from "./popups";
import { popupTag } from "./site-popup";

export type PopupFormState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: boolean; at: number };

/** The admin list, the website's cached pop-ups (updateTag) and every public page that may show one. */
const refresh = (schoolId: number) => {
  updateTag(popupTag(schoolId));
  revalidatePath("/", "layout");
};
const idOf = (f: FormData) => {
  const id = Number(f.get("id"));
  return Number.isInteger(id) && id > 0 ? id : null;
};

/** Adds a pop-up (no `id`) or saves one (`id`). */
export async function savePopupAction(_prev: PopupFormState, formData: FormData): Promise<PopupFormState> {
  const user = await assertPermission("settings.manage");
  const values: Record<string, string> = Object.fromEntries(POPUP_FIELDS.map((k) => [k, String(formData.get(k) ?? "")]));
  values.everyPage = formData.get("everyPage") === "on" ? "on" : "";
  values.isActive = formData.get("isActive") === "on" ? "on" : "";
  const parsed = parsePopupForm(formData);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return { errors, values, at: Date.now() };
  }
  const { school, sdb } = await getSchoolDb();
  const id = idOf(formData);
  if (id) {
    if (!(await updatePopup(sdb, school.id, id, parsed.data, user.id))) return { errors: { form: "notFound" }, values, at: Date.now() };
  } else {
    const r = await addPopup(sdb, school.id, parsed.data, user.id);
    if (!r.ok) return { errors: { form: r.error }, values, at: Date.now() };
  }
  refresh(school.id);
  return { saved: true, at: Date.now() };
}

export async function togglePopupAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await setPopupActive(sdb, school.id, id, formData.get("on") === "1", user.id);
  refresh(school.id);
}

export async function removePopupAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await removePopup(sdb, school.id, id, user.id);
  refresh(school.id);
}

export async function movePopupAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await movePopup(sdb, school.id, id, formData.get("step") === "up" ? -1 : 1, user.id);
  refresh(school.id);
}

export async function removePopupImageAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await removePopupImage(sdb, school.id, id, user.id);
  refresh(school.id);
}
