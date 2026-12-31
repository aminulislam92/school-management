"use server";

// The school's admission circulars (T6.9): save, publish / take back, delete.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parseCircularForm } from "./admission-schema";
import { circularChoices, deleteCircular, saveCircular, setCircularPublished, setSeatOpen } from "./circulars";
import { after } from "next/server";
import { pingIndexNow } from "@/server/seo/indexnow";

export type CircularState = { errors?: Record<string, string>; values?: Record<string, string>; done?: boolean; at?: number };
export type PublishState = { error?: string; at?: number };

const refresh = (id?: number) => {
  revalidatePath("/admin/admission");
  if (id) revalidatePath(`/admin/admission/${id}`);
  revalidatePath("/");
  revalidatePath("/admission");
};

/** Bound with the circular id (null = new). A new one opens its own page. */
export async function saveCircularAction(id: number | null, _prev: CircularState, formData: FormData): Promise<CircularState> {
  const user = await assertPermission("admission.manage");
  const { school, sdb } = await getSchoolDb();
  const { classes } = await circularChoices(sdb);
  const values = Object.fromEntries([...formData.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));
  const p = parseCircularForm(formData, classes.map((c) => c.id));
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await saveCircular(sdb, school.id, id, p.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refresh(r.id);
  if (id === null) redirect(`/admin/admission/${r.id}?saved=new`);
  return { done: true, at: Date.now() };
}

export async function publishCircularAction(id: number, publish: boolean): Promise<PublishState> {
  const user = await assertPermission("admission.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await setCircularPublished(sdb, school.id, id, publish, user.id);
  refresh(id);
  if (r.ok && publish) after(() => pingIndexNow(school.id, [`/admission/${id}`, "/admission", "/"])); // Bing and others at once (T19.8)
  return r.ok ? { at: Date.now() } : { error: r.error, at: Date.now() };
}

/** Stop one class early, or open it again (the circular page's per-class button). */
export async function setSeatOpenAction(seatId: number, open: boolean) {
  const user = await assertPermission("admission.manage");
  const { school, sdb } = await getSchoolDb();
  const circularId = await setSeatOpen(sdb, school.id, seatId, open, user.id);
  if (circularId) refresh(circularId);
}

export async function deleteCircularAction(id: number) {
  const user = await assertPermission("admission.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await deleteCircular(sdb, school.id, id, user.id);
  if (!r.ok) return;
  refresh();
  redirect("/admin/admission?deleted=1");
}
