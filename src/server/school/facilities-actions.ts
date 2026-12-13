"use server";

// /admin/settings/website/facilities — the school's facilities (the picture goes through
// /api/files/upload, kind siteFacility).
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { addFacility, moveFacility, parseFacilityForm, removeFacility, setFacilitiesAuto, updateFacility } from "./facilities";

export type FacilityFormState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: boolean; at: number };

const refresh = () => {
  revalidatePath("/admin/settings/website/facilities");
  revalidatePath("/");
  revalidatePath("/facilities");
};
const idOf = (f: FormData) => {
  const id = Number(f.get("id"));
  return Number.isInteger(id) && id > 0 ? id : null;
};

/** Adds a facility (no `id`) or saves one (`id`). */
export async function saveFacilityAction(_prev: FacilityFormState, formData: FormData): Promise<FacilityFormState> {
  const user = await assertPermission("settings.manage");
  const values = { name: String(formData.get("name") ?? ""), description: String(formData.get("description") ?? "") };
  const parsed = parseFacilityForm(formData);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors, values, at: Date.now() };
  }
  const { school, sdb } = await getSchoolDb();
  const id = idOf(formData);
  if (id) await updateFacility(sdb, school.id, id, parsed.data, user.id);
  else {
    const r = await addFacility(sdb, school.id, parsed.data, user.id);
    if (!r.ok) return { errors: { form: r.error }, values, at: Date.now() };
  }
  refresh();
  return { saved: true, at: Date.now() };
}

export async function removeFacilityAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await removeFacility(sdb, school.id, id, user.id);
  refresh();
}

export async function moveFacilityAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await moveFacility(sdb, school.id, id, formData.get("step") === "up" ? -1 : 1, user.id);
  refresh();
}

/** The home page row moving by itself, on or off (a checkbox). */
export async function setFacilitiesAutoAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const { school, sdb } = await getSchoolDb();
  await setFacilitiesAuto(sdb, school.id, formData.get("auto") === "on", user.id);
  refresh();
}
