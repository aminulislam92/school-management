"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { setSchoolDemo, type SetDemoResult } from "./demo-school";

export type DemoSchoolState = { error?: Exclude<SetDemoResult, { ok: true }>["error"]; code?: string; at?: number };

export async function setSchoolDemoAction(_prev: DemoSchoolState, formData: FormData): Promise<DemoSchoolState> {
  const user = await assertPermission("super.manage");
  const id = Number(formData.get("id"));
  const on = formData.get("on") === "1";
  const code = String(formData.get("confirm") ?? "");
  if (!Number.isInteger(id) || id <= 0) return { error: "notFound", at: Date.now() };
  const r = await setSchoolDemo(id, on, code, user.id);
  if (!r.ok) return { error: r.error, code, at: Date.now() };
  revalidatePath(`/super/schools/${id}`);
  revalidatePath("/super/schools");
  return { at: Date.now() };
}
