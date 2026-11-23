"use server";

// The super admin's own profile (T6.14). Every action: super.manage, and only the person's own row.
import { revalidatePath } from "next/cache";
import { assertPermission, createSession } from "@/server/auth/dal";
import { confirmEmailChange, logoutOtherDevices, requestEmailChange, saveSuperProfile } from "./profile";

export type ProfileState = { error?: "displayName" | "phone"; done?: boolean; values?: { displayName: string; phone: string }; at?: number };

export async function saveSuperProfileAction(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await assertPermission("super.manage");
  const values = { displayName: String(formData.get("displayName") ?? ""), phone: String(formData.get("phone") ?? "") };
  const r = await saveSuperProfile(user.id, values);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath("/super", "layout");
  return { done: true, at: Date.now() };
}

export type EmailChangeState = {
  step: "request" | "code" | "done";
  newEmail?: string;
  email?: string;
  error?: "password" | "email" | "same" | "taken" | "tooMany" | "notSent" | "invalid";
  /** the code just sent: its countdown */
  code?: { at: number; expiresIn: number; minutes: number };
  at?: number;
};

/** Two steps in one form (the form sends `step`): the password and the new address, then the code. */
export async function emailChangeAction(prev: EmailChangeState, formData: FormData): Promise<EmailChangeState> {
  const user = await assertPermission("super.manage");
  if (formData.get("step") === "confirm") {
    const r = await confirmEmailChange(user.id, String(formData.get("code") ?? ""));
    if (!r.ok) return { ...prev, step: r.error === "taken" ? "request" : "code", error: r.error, at: Date.now() };
    revalidatePath("/super", "layout");
    return { step: "done", email: r.email, at: Date.now() };
  }
  const newEmail = String(formData.get("newEmail") ?? "");
  const r = await requestEmailChange(user.id, { password: String(formData.get("password") ?? ""), newEmail });
  if (!r.ok) return { step: "request", newEmail, error: r.error, at: Date.now() };
  return { step: "code", newEmail: newEmail.trim().toLowerCase(), code: { at: Date.now(), expiresIn: r.minutes * 60, minutes: r.minutes }, at: Date.now() };
}

/** Log out every other device; this one gets a fresh cookie and stays in. */
export async function logoutOtherDevicesAction(): Promise<{ ok: true }> {
  const user = await assertPermission("super.manage");
  const ver = await logoutOtherDevices(user.id);
  await createSession({ uid: user.id, sch: user.schoolId, roles: user.roles, ver });
  revalidatePath("/super/profile");
  return { ok: true };
}
