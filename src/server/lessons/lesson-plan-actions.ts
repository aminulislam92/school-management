"use server";

// Class plans (T15.2). Writing: lessonPlan.write (a teacher: their own subjects, checked again in
// lesson-plans.ts); the school's choices: lessonPlan.approve. Both through `sdb`.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { type LessonPlanField, LESSON_PLAN_KINDS, type LessonPlanKind, parseLessonPlanForm } from "@/server/services/lesson-plan";
import { copyToSections, saveLessonPlan, saveLessonPlanSettings, submitLessonPlan } from "./lesson-plans";

const FIELDS = ["kind", "date", "sectionId", "subjectId", "topic", "outcomes", "method", "materials", "assessment"] as const;

export type LessonPlanFormState = {
  error?: LessonPlanField | "notYours" | "locked" | "notFound";
  done?: "saved" | "submitted" | "published";
  copied?: number;
  skipped?: number;
  values?: Record<string, string>;
  at?: number;
};

/** Save as a draft, or save and hand in (`intent`); optionally the same plan for other sections. */
export async function saveLessonPlanAction(_prev: LessonPlanFormState, formData: FormData): Promise<LessonPlanFormState> {
  const user = await assertPermission("lessonPlan.write");
  const get = (k: LessonPlanField) => (formData.get(k) as string | null) ?? null;
  const values = Object.fromEntries(FIELDS.map((k) => [k, get(k) ?? ""]));
  const r = parseLessonPlanForm(get);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const saved = await saveLessonPlan(sdb, school.id, user, r.value);
  if (!saved.ok) return { error: saved.error as LessonPlanFormState["error"], values, at: Date.now() };
  const also = formData.getAll("alsoSections").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const copy = also.length ? await copyToSections(sdb, school.id, user, r.value, also) : { copied: 0, skipped: 0 };
  let done: LessonPlanFormState["done"] = "saved";
  if (formData.get("intent") === "submit") {
    const s = await submitLessonPlan(sdb, user, saved.id);
    if (!s.ok) return { error: s.error as LessonPlanFormState["error"], values, at: Date.now() };
    done = s.status === "PUBLISHED" ? "published" : "submitted";
  }
  revalidatePath("/admin/lesson-plans", "layout");
  return { done, copied: copy.copied, skipped: copy.skipped, values, at: Date.now() };
}

export type LessonSettingsState = { done?: boolean; error?: "mode"; at?: number };

export async function saveLessonPlanSettingsAction(_prev: LessonSettingsState, formData: FormData): Promise<LessonSettingsState> {
  const user = await assertPermission("lessonPlan.approve");
  const mode = formData.get("mode") as LessonPlanKind;
  if (!LESSON_PLAN_KINDS.includes(mode)) return { error: "mode", at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await saveLessonPlanSettings(sdb, school.id, user.id, { mode, approval: formData.get("approval") === "on", showFull: formData.get("showFull") === "on" });
  revalidatePath("/admin/lesson-plans", "layout");
  return { done: true, at: Date.now() };
}
