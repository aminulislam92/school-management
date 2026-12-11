"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { isDemoStep } from "@/server/demo/demo-steps";
import { fillDemoStep, resetDemoNow, type DemoFillResult, type DemoResetResult } from "./demo-fill";

export type DemoFillState = { step?: string; result?: DemoFillResult; at?: number };

/** One demo into a demo school (the super admin only). */
export async function fillDemoAction(schoolId: number, _prev: DemoFillState, formData: FormData): Promise<DemoFillState> {
  const user = await assertPermission("super.manage");
  const step = String(formData.get("step") ?? "");
  if (!isDemoStep(step)) return { step, result: { ok: false, error: "notFound" }, at: Date.now() };
  const result = await fillDemoStep(schoolId, step, user.id);
  revalidatePath(`/super/schools/${schoolId}`);
  return { step, result, at: Date.now() };
}

export type DemoResetState = { result?: DemoResetResult; code?: string; at?: number };

/** T22.5: the demo school back to its start and filled again (its code typed again). */
export async function resetDemoAction(schoolId: number, _prev: DemoResetState, formData: FormData): Promise<DemoResetState> {
  const user = await assertPermission("super.manage");
  const code = String(formData.get("confirm") ?? "");
  const result = await resetDemoNow(schoolId, code, user.id);
  revalidatePath(`/super/schools/${schoolId}`);
  return { result, code: result.ok ? "" : code, at: Date.now() };
}
