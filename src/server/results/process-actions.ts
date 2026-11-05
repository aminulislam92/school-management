"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { processResults, type ProcessTarget } from "./process";

export type ProcessState = { error?: string; missing?: number; done?: { students: number; passed: number; missing: number }; at?: number };

/** Bound to the target on the page. Field `anyway=1` = process even with marks missing. */
export async function processResultsAction(target: ProcessTarget, _prev: ProcessState, formData: FormData): Promise<ProcessState> {
  const user = await assertPermission("result.process");
  const { school, sdb } = await getSchoolDb();
  const r = await processResults(sdb, school.id, target, user.id, { allowMissing: formData.get("anyway") === "1" });
  if (!r.ok) return { error: r.error, missing: r.missing, at: Date.now() };
  revalidatePath("/admin/results/process");
  revalidatePath("/admin/results/config");
  return { done: { students: r.students, passed: r.passed, missing: r.missing }, at: Date.now() };
}
