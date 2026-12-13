"use server";

// /admin/settings/website/side-links — the "important links" columns beside the public pages:
// shown or not, and both lists (sent by the form as JSON, checked again here: side-links.ts).
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { sideListSchema } from "./side-links";
import { saveSideLinks } from "./side-columns";

export type SideLinksFormState = { error?: string; values?: { on: boolean; left: string; right: string }; saved?: boolean; at: number };

function list(raw: FormDataEntryValue | null) {
  try {
    return sideListSchema.safeParse(JSON.parse(String(raw ?? "")));
  } catch {
    return null;
  }
}

export async function saveSideLinksAction(_prev: SideLinksFormState, formData: FormData): Promise<SideLinksFormState> {
  const user = await assertPermission("settings.manage");
  const values = { on: formData.get("on") === "on", left: String(formData.get("left") ?? ""), right: String(formData.get("right") ?? "") };
  const left = list(formData.get("left"));
  const right = list(formData.get("right"));
  if (!left?.success || !right?.success) {
    const issue = [left, right].flatMap((r) => (r && !r.success ? r.error.issues : []))[0];
    return { error: issue?.message === "tooMany" ? "tooMany" : "form", values, at: Date.now() };
  }
  const { school, sdb } = await getSchoolDb();
  await saveSideLinks(sdb, school.id, { on: values.on, left: left.data, right: right.data }, user.id);
  revalidatePath("/admin/settings/website/side-links");
  revalidatePath("/", "layout"); // every public page shows them
  return { saved: true, at: Date.now() };
}
