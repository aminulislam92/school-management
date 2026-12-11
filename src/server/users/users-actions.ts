"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { RowActionState } from "@/server/academic/class-actions";
import { DEMO_REFUSAL, isDemoSchool } from "@/server/demo/demo-guard";
import { adminResetPassword, setUserActive } from "./users";

export type ResetState = { error?: string; tempPassword?: string; at?: number };

const userIdOf = (f: FormData) => {
  const n = Number(f.get("userId"));
  return Number.isInteger(n) && n > 0 ? n : null;
};

export async function setUserActiveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("user.manage");
  const userId = userIdOf(formData);
  if (!userId) return { error: "notFound", at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  if (formData.get("active") !== "1" && (await isDemoSchool(sdb))) return { error: DEMO_REFUSAL, at: Date.now() }; // T22.2
  const r = await setUserActive(sdb, school.id, userId, formData.get("active") === "1", user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath("/admin/users");
  revalidatePath("/admin/staff");
  revalidatePath("/admin/students", "layout"); // student profile and the student logins page
  return { at: Date.now() };
}

export async function resetPasswordAction(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const user = await assertPermission("user.manage");
  const userId = userIdOf(formData);
  if (!userId) return { error: "notFound", at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  if (await isDemoSchool(sdb)) return { error: DEMO_REFUSAL, at: Date.now() }; // T22.2: the demo logins stay as they are
  const r = await adminResetPassword(sdb, school.id, userId, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  return { tempPassword: r.tempPassword, at: Date.now() }; // shown once, in this row only
}
