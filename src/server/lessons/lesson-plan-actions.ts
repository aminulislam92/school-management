"use server";

// Class plans (T15.2). Writing: lessonPlan.write (a teacher: their own subjects, checked again in
// lesson-plans.ts); the school's choices and reviewing (T15.3): lessonPlan.approve. All through `sdb`.
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { type LessonPlanField, LESSON_PLAN_KINDS, type LessonPlanKind, NOTE_MAX, parseLessonPlanForm, parseTaught } from "@/server/services/lesson-plan";
import { type Carried, copyToSections, markTaught, reviewLessonPlan, saveLessonPlan, saveLessonPlanSettings, submitLessonPlan } from "./lesson-plans";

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

export type LessonReviewState = { done?: "PUBLISHED" | "RETURNED"; error?: "note" | "notWaiting" | "notFound"; note?: string; at?: number };

/** Approve (→ published) or return with a note (T15.3). */
export async function reviewLessonPlanAction(_prev: LessonReviewState, formData: FormData): Promise<LessonReviewState> {
  const user = await assertPermission("lessonPlan.approve");
  const id = Number(formData.get("id"));
  const decision = formData.get("decision") === "approve" ? "approve" : "return";
  const note = String(formData.get("note") ?? "").slice(0, NOTE_MAX);
  if (!Number.isInteger(id) || id <= 0) return { error: "notFound", note, at: Date.now() };
  const { sdb } = await getSchoolDb();
  const r = await reviewLessonPlan(sdb, user.id, id, decision, note);
  if (!r.ok) return { error: r.error as LessonReviewState["error"], note, at: Date.now() };
  revalidatePath("/admin/lesson-plans", "layout");
  revalidatePath("/admin");
  return { done: r.status as "PUBLISHED" | "RETURNED", at: Date.now() };
}

export type TaughtState = { done?: boolean; carried?: Carried | null; error?: "taught" | "note" | "notFound" | "notYet"; values?: { taught: string; note: string; carry: boolean }; at?: number };

/** After the class (T15.5): taught / partly / not, with a note; the rest optionally into the next plan. */
export async function markTaughtAction(_prev: TaughtState, formData: FormData): Promise<TaughtState> {
  const user = await assertPermission("lessonPlan.write");
  const get = (k: "taught" | "note" | "carry") => (formData.get(k) as string | null) ?? null;
  const values = { taught: get("taught") ?? "", note: get("note") ?? "", carry: get("carry") === "on" };
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "notFound", values, at: Date.now() };
  const r = parseTaught(get);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const t = await getTranslations("lessonPlans.taught");
  const saved = await markTaught(sdb, school.id, user, id, r.value, toDhakaYmd(new Date()), (topic, note) => t("carriedText", { topic, note }));
  if (!saved.ok) return { error: saved.error as TaughtState["error"], values, at: Date.now() };
  revalidatePath("/admin/lesson-plans", "layout");
  return { done: true, carried: saved.carried, values, at: Date.now() };
}
