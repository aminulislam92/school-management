"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { saveResultConfig } from "./config";
import { parseConfigForm } from "./config-schema";

export type ConfigFormState = {
  errors?: Record<string, string>;
  total?: number;
  values?: Record<string, string>;
  also?: number[];
  saved?: number[];
  skipped?: number[];
  reprocess?: number[];
  at?: number;
};

/** One class's result config (bound on the page), and optionally the same for other classes (field `also`). */
export async function saveResultConfigAction(sessionId: number, classId: number, _prev: ConfigFormState, formData: FormData): Promise<ConfigFormState> {
  const user = await assertPermission("result.process");
  const { school, sdb } = await getSchoolDb();
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (k !== "also" && typeof v === "string") values[k] = v;
  const also = formData.getAll("also").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const parsed = parseConfigForm(values);
  if (!parsed.ok) return { errors: parsed.errors, total: parsed.total, values, also, at: Date.now() };
  const r = await saveResultConfig(sdb, school.id, sessionId, classId, also, parsed.data, user.id);
  if (!r.ok) return { errors: r.errors, values, also, at: Date.now() };
  revalidatePath("/admin/results/config");
  return { saved: r.saved, skipped: r.skipped, reprocess: r.reprocess, values, at: Date.now() };
}
