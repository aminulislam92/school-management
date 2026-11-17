"use server";

// Grade scales (ADMIN, US-7.3): save from the form, delete from the list. Logic: scales.ts.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parseScaleForm } from "./scale-schema";
import { deleteScale, saveScale } from "./scales";

export type ScaleFormState = { errors?: Record<string, string>; values?: Record<string, string>; at?: number };
export type ScaleRowState = { error?: string; at?: number };

const LIST = "/admin/results/scales";

/** `id` bound on the page: null = a new scale. */
export async function saveScaleAction(id: number | null, _prev: ScaleFormState, formData: FormData): Promise<ScaleFormState> {
  const user = await assertPermission("result.process");
  const { school, sdb } = await getSchoolDb();
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") values[k] = v;
  const parsed = parseScaleForm(values);
  if (!parsed.ok) return { errors: parsed.errors, values, at: Date.now() };
  const r = await saveScale(sdb, school.id, id, parsed.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  revalidatePath(LIST);
  revalidatePath("/admin/results/config");
  redirect(`${LIST}?saved=${r.id}`);
}

export async function deleteScaleAction(_prev: ScaleRowState, formData: FormData): Promise<ScaleRowState> {
  const user = await assertPermission("result.process");
  const { school, sdb } = await getSchoolDb();
  const r = await deleteScale(sdb, school.id, Number(formData.get("id")), user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(LIST);
  return { at: Date.now() };
}
