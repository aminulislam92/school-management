"use server";

// /admin/settings/website/committee — the committee's members (the photo goes through
// /api/files/upload, kind siteMember).
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { addMember, moveMember, removeMember, removeMemberPhoto, setCommitteeTitle, updateMember } from "./committee";
import { parseMemberForm } from "./committee-schema";

export type MemberFormState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: boolean; at: number };

const refresh = () => {
  revalidatePath("/admin/settings/website/committee");
  revalidatePath("/");
  revalidatePath("/committee");
};
const idOf = (f: FormData) => {
  const id = Number(f.get("id"));
  return Number.isInteger(id) && id > 0 ? id : null;
};
const valuesOf = (f: FormData) =>
  Object.fromEntries(["name", "post", "phone", "showPhone", "qualification", "occupation", "presentAddress", "permanentAddress", "sameAddress", "showAddress"].map((k) => [k, String(f.get(k) ?? "")]));

/** Adds a member (no `id`) or saves one (`id`). */
export async function saveMemberAction(_prev: MemberFormState, formData: FormData): Promise<MemberFormState> {
  const user = await assertPermission("settings.manage");
  const parsed = parseMemberForm(formData);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors, values: valuesOf(formData), at: Date.now() };
  }
  const { school, sdb } = await getSchoolDb();
  const id = idOf(formData);
  if (id) await updateMember(sdb, school.id, id, parsed.data, user.id);
  else {
    const r = await addMember(sdb, school.id, parsed.data, user.id);
    if (!r.ok) return { errors: { form: r.error }, values: valuesOf(formData), at: Date.now() };
  }
  refresh();
  return { saved: true, at: Date.now() };
}

export async function removeMemberAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await removeMember(sdb, school.id, id, user.id);
  refresh();
}

export async function moveMemberAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await moveMember(sdb, school.id, id, formData.get("step") === "up" ? -1 : 1, user.id);
  refresh();
}

export async function removeMemberPhotoAction(formData: FormData) {
  const user = await assertPermission("settings.manage");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await removeMemberPhoto(sdb, school.id, id, user.id);
  refresh();
}

export async function saveCommitteeTitleAction(_prev: { saved?: boolean; at: number }, formData: FormData): Promise<{ saved?: boolean; at: number }> {
  const user = await assertPermission("settings.manage");
  const { school, sdb } = await getSchoolDb();
  await setCommitteeTitle(sdb, school.id, String(formData.get("committeeTitle") ?? ""), user.id);
  refresh();
  return { saved: true, at: Date.now() };
}
