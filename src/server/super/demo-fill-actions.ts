"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { isDemoStep } from "@/server/demo/demo-steps";
import { fillDemoStep, type DemoFillResult } from "./demo-fill";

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
