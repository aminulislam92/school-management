"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { isDemoStep } from "@/server/demo/demo-steps";
import { parseScheduleForm, type ScheduleValues } from "@/server/demo/demo-schedule-rules";
import { saveDemoSchedule, seenDemoAlert } from "@/server/demo/demo-schedule";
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

// ── T22.6: the automatic reset ───────────────────────────────────────────

export type DemoScheduleState = { errors?: Record<string, string>; values?: ScheduleValues; saved?: boolean; at?: number };

export async function saveDemoScheduleAction(schoolId: number, _prev: DemoScheduleState, formData: FormData): Promise<DemoScheduleState> {
  const user = await assertPermission("super.manage");
  const values: ScheduleValues = {
    isOn: formData.get("isOn") === "on" ? "on" : "",
    mode: String(formData.get("mode") ?? ""),
    time: String(formData.get("time") ?? ""),
    everyHours: String(formData.get("everyHours") ?? ""),
    weekday: String(formData.get("weekday") ?? ""),
    steps: formData.getAll("steps").map(String),
  };
  const p = parseScheduleForm(values);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await saveDemoSchedule(schoolId, p.data, user.id);
  if (!r.ok) return { errors: { form: r.error }, values, at: Date.now() };
  revalidatePath(`/super/schools/${schoolId}`);
  return { saved: true, at: Date.now() };
}

/** The super admin saw a failed reset: it leaves the bell. */
export async function seenDemoAlertAction(schoolId: number) {
  await assertPermission("super.manage");
  await seenDemoAlert(schoolId);
  revalidatePath("/super", "layout");
}
