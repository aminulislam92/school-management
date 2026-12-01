"use server";

// Homework (T15.7): give, change, take back, its file; T15.8 who handed it in. lessonPlan.write (a teacher: their own
// section-subject pairs, checked again in homework.ts). Always `sdb`.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { toDhakaYmd } from "@/lib/dates";
import { assertPermission } from "@/server/auth/dal";
import { type HomeworkField, parseHomeworkForm } from "@/server/services/homework";
import { cancelHomework, createHomework, getHomework, removeHomeworkFile, saveHomeworkChecks, updateHomework } from "./homework";

const FIELDS = ["sectionId", "subjectId", "title", "details", "dueDate"] as const;

export type HomeworkFormState = { error?: HomeworkField | "notYours" | "notFound" | "cancelled"; done?: boolean; values?: Record<string, string>; at?: number };

/** New homework (→ its page, to add a file), or changes to one (`id`). */
export async function saveHomeworkAction(_prev: HomeworkFormState, formData: FormData): Promise<HomeworkFormState> {
  const user = await assertPermission("lessonPlan.write");
  // a new one names its section and subject as one choice, "sectionId:subjectId"
  const pair = String(formData.get("pair") ?? "").split(":");
  const get = (k: HomeworkField) => (k === "sectionId" && pair.length === 2 ? pair[0] : k === "subjectId" && pair.length === 2 ? pair[1] : ((formData.get(k) as string | null) ?? null));
  const values = { ...Object.fromEntries(FIELDS.map((k) => [k, get(k) ?? ""])), pair: pair.join(":") };
  const id = Number(formData.get("id") ?? 0);
  const { school, sdb } = await getSchoolDb();
  const today = toDhakaYmd(new Date());
  if (id > 0) {
    const h = await getHomework(sdb, user, id);
    if (!h) return { error: "notFound", values, at: Date.now() };
    const r = parseHomeworkForm((k) => (k === "sectionId" ? String(h.sectionId) : k === "subjectId" ? String(h.subjectId) : get(k)), today, h.dueDate.toISOString().slice(0, 10));
    if (!r.ok) return { error: r.error, values, at: Date.now() };
    const u = await updateHomework(sdb, user, id, r.value);
    if (!u.ok) return { error: u.error as HomeworkFormState["error"], values, at: Date.now() };
    revalidatePath("/admin/homework", "layout");
    return { done: true, values, at: Date.now() };
  }
  const r = parseHomeworkForm(get, today);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  const plan = Number(formData.get("lessonPlanId") ?? 0);
  const c = await createHomework(sdb, school.id, user, r.value, Number.isInteger(plan) && plan > 0 ? plan : null);
  if (!c.ok) return { error: c.error as HomeworkFormState["error"], values, at: Date.now() };
  revalidatePath("/admin/homework", "layout");
  redirect(`/admin/homework/${c.id}?new=1`);
}

/** Take it back (off the portal). */
export async function cancelHomeworkAction(id: number): Promise<void> {
  const user = await assertPermission("lessonPlan.write");
  const { sdb } = await getSchoolDb();
  await cancelHomework(sdb, user, id);
  revalidatePath("/admin/homework", "layout");
}

export async function removeHomeworkFileAction(id: number): Promise<void> {
  const user = await assertPermission("lessonPlan.write");
  const { sdb } = await getSchoolDb();
  await removeHomeworkFile(sdb, user, id);
  revalidatePath("/admin/homework", "layout");
}

export type ChecksState = { done?: { done: number; of: number }; error?: "notFound" | "cancelled"; at?: number };

/** The teacher's ticks: the students ticked handed it in, the rest did not. */
export async function saveHomeworkChecksAction(id: number, _prev: ChecksState, formData: FormData): Promise<ChecksState> {
  const user = await assertPermission("lessonPlan.write");
  const ids = formData.getAll("done").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const { school, sdb } = await getSchoolDb();
  const r = await saveHomeworkChecks(sdb, school.id, user, id, ids);
  if (!r.ok) return { error: r.error as ChecksState["error"], at: Date.now() };
  revalidatePath("/admin/homework", "layout");
  return { done: { done: r.done, of: r.of }, at: Date.now() };
}
