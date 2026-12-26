"use server";

// Google Search Console actions (T19.4–T19.6): the super admin's connection and per-school
// buttons on /super/search, and a school admin's "submit again" on the dashboard (once a day).
import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { clearGoogle, saveGoogle, type SaveGoogleError, testGoogle } from "./google-settings";
import { askAgain, refreshSchool, submitSchool, type SubmitError } from "./search-console";
import type { GoogleFailure } from "./google-api";

export type GoogleSaveState = { error?: SaveGoogleError; done?: boolean; property?: string; at?: number };

export async function saveGoogleAction(_prev: GoogleSaveState, formData: FormData): Promise<GoogleSaveState> {
  const user = await assertPermission("super.manage");
  const keyFile = String(formData.get("keyFile") ?? "").slice(0, 20_000);
  const property = String(formData.get("property") ?? "").slice(0, 255);
  const r = await saveGoogle({ keyFile, property }, user.id);
  if (!r.ok) return { error: r.error, property, at: Date.now() };
  revalidatePath("/super/search");
  return { done: true, property, at: Date.now() };
}

export async function clearGoogleAction(): Promise<{ ok: true }> {
  const user = await assertPermission("super.manage");
  await clearGoogle(user.id);
  revalidatePath("/super/search");
  return { ok: true };
}

export type GoogleTestState = { ok?: boolean; error?: GoogleFailure | "noAccess" | "notSet"; at?: number };

export async function testGoogleAction(): Promise<GoogleTestState> {
  const user = await assertPermission("super.manage");
  const r = await testGoogle(user.id);
  revalidatePath("/super/search");
  return r.ok ? { ok: true, at: Date.now() } : { ok: false, error: r.error, at: Date.now() };
}

export type SchoolSubmitState = { ok?: boolean; error?: SubmitError; at?: number };

/** The super admin: "submit again" or "check now" for one school. */
export async function superSchoolSearchAction(schoolId: number, kind: "submit" | "refresh"): Promise<SchoolSubmitState> {
  await assertPermission("super.manage");
  const r = kind === "submit" ? await submitSchool(schoolId) : await refreshSchool(schoolId);
  revalidatePath("/super/search");
  return { ...r, at: Date.now() };
}

/** A school admin: "submit again" from the dashboard card, once a day, only for their own school. */
export async function schoolAskAgainAction(): Promise<SchoolSubmitState> {
  const user = await assertPermission("settings.manage");
  if (!user.schoolId) return { ok: false, error: "notFound", at: Date.now() };
  const r = await askAgain(user.schoolId);
  revalidatePath("/admin");
  return { ...r, at: Date.now() };
}
