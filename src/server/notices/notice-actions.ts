"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parseNoticeForm } from "./notice-schema";
import { deleteNotice, removeAttachment, saveNotice, setPublished } from "./notices";
import { after } from "next/server";
import { pingNotice } from "@/server/seo/indexnow";

export type NoticeState = { errors?: Record<string, string>; values?: Record<string, string>; done?: boolean; at?: number };

const KEYS = ["title", "body", "audience", "classId", "sectionId", "onWebsite"];
const refresh = (id?: number) => {
  revalidatePath("/admin/notices");
  if (id) revalidatePath(`/admin/notices/${id}`);
  revalidatePath("/admin");
};

/** Bound with the notice id (null = new). A new notice opens its own page, where the PDF can be added. */
export async function saveNoticeAction(id: number | null, _prev: NoticeState, formData: FormData): Promise<NoticeState> {
  const user = await assertPermission("notice.manage");
  const { school, sdb } = await getSchoolDb();
  const values = Object.fromEntries(KEYS.map((k) => [k, String(formData.get(k) ?? "")]));
  const p = parseNoticeForm(formData);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await saveNotice(sdb, school.id, id, p.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refresh(r.id);
  if (id === null) redirect(`/admin/notices/${r.id}?saved=new`);
  return { done: true, at: Date.now() };
}

export async function setPublishedAction(id: number, publish: boolean) {
  const user = await assertPermission("notice.manage");
  const { school, sdb } = await getSchoolDb();
  await setPublished(sdb, school.id, id, publish, user.id);
  refresh(id);
  if (publish) after(() => pingNotice(school.id, id)); // Bing and others at once (T19.8)
}

export async function deleteNoticeAction(id: number) {
  const user = await assertPermission("notice.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await deleteNotice(sdb, school.id, id, user.id);
  if (!r.ok) return;
  refresh();
  redirect("/admin/notices?deleted=1");
}

export async function removeAttachmentAction(id: number) {
  const user = await assertPermission("notice.manage");
  const { school, sdb } = await getSchoolDb();
  await removeAttachment(sdb, school.id, id, user.id);
  refresh(id);
}
