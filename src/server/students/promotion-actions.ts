"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { PROMO_ACTIONS, type PromoAction } from "@/server/services/promotion";
import { runPromotion, type PromotionRowInput } from "./promotion";

export type PromotionState = {
  error?: string;
  rows?: Record<number, string>; // enrollmentId → error code
  values?: Record<string, string>;
  at?: number;
};

const int = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").trim());
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Run the promotion (bound to session + class on the page). Fields per student: a:<id>, s:<id>, g:<id>, r:<id>; plus ids and sure. */
export async function runPromotionAction(sessionId: number, classId: number, _prev: PromotionState, formData: FormData): Promise<PromotionState> {
  const user = await assertPermission("student.promote");
  const { school, sdb } = await getSchoolDb();
  const values = Object.fromEntries([...formData.entries()].filter(([k]) => /^[asgr]:\d+$/.test(k)).map(([k, v]) => [k, String(v)]));
  if (formData.get("sure") !== "1") return { error: "sure", values, at: Date.now() };
  const ids = String(formData.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const rows: PromotionRowInput[] = ids.map((id) => {
    const a = String(formData.get(`a:${id}`) ?? "");
    return {
      enrollmentId: id,
      action: ((PROMO_ACTIONS as readonly string[]).includes(a) ? a : "DETAIN") as PromoAction,
      sectionId: int(formData.get(`s:${id}`)),
      groupId: int(formData.get(`g:${id}`)),
      roll: int(formData.get(`r:${id}`)),
    };
  });
  const r = await runPromotion(sdb, school.id, sessionId, classId, rows, user.id);
  if (!r.ok) return { error: r.error, rows: r.rows, values, at: Date.now() };
  revalidatePath("/admin/students/promotion");
  revalidatePath("/admin/students");
  // The class has nobody left to move, so the form disappears: say what happened on the page.
  redirect(`/admin/students/promotion?session=${sessionId}&class=${classId}&done=${r.promoted}-${r.detained}-${r.graduated}`);
}
