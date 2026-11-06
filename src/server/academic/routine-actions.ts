"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission, requireFeature } from "@/server/auth/dal";
import type { Clash } from "@/server/services/routine";
import { readRoutineForm } from "@/server/services/routine";
import { routineEditor, saveRoutine } from "./routine";

export type RoutineState = { times?: Record<number, string>; clashes?: Clash[]; error?: string; done?: "saved" | "unchanged"; values?: Record<string, string>; periods?: number; at?: number };

/** The whole week of one section (bound on the page). */
export async function saveRoutineAction(sectionId: number, _prev: RoutineState, formData: FormData): Promise<RoutineState> {
  const user = await assertPermission("academic.manage");
  await requireFeature("routine");
  const { school, sdb } = await getSchoolDb();
  const ed = await routineEditor(sdb, sectionId);
  if (!ed) return { error: "notFound", at: Date.now() };
  const periods = Number(formData.get("periods")) || 1;
  const values = Object.fromEntries([...formData.entries()].filter(([k]) => /^(t|c):/.test(k)).map(([k, v]) => [k, String(v)]));
  const r = await saveRoutine(sdb, school.id, sectionId, readRoutineForm(formData, ed.days, periods), user.id);
  if (!r.ok) return { times: r.times, clashes: r.clashes, error: r.error, values, periods, at: Date.now() };
  revalidatePath("/admin/academic/routine");
  return { done: r.changed ? "saved" : "unchanged", at: Date.now() };
}
