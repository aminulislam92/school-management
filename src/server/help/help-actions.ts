"use server";

// Help requests (T6.16). The school's two actions stay open in view-only mode (a suspended school
// may need help most; listed in write-guard.test.ts): they check the login and "help.request"
// themselves and only touch the school's own requests. The super admin's answer: super.manage.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { answerAsPlatform, createHelpRequest, replyAsSchool } from "./help";
import { type HelpField, parseHelpForm, parseReply, parseStatus } from "./help-schema";

/** A school admin of this school (the session is bound to the school's host), or null. */
async function schoolAdmin() {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword || user.schoolId === null || !can(user.roles, "help.request")) return null;
  return user;
}

export type HelpFormState = { error?: HelpField | "forbidden"; values?: Record<HelpField, string>; created?: { id: number; number: string }; at?: number };

export async function createHelpRequestAction(_prev: HelpFormState, formData: FormData): Promise<HelpFormState> {
  const user = await schoolAdmin();
  if (!user) return { error: "forbidden", at: Date.now() };
  const get = (k: HelpField) => (formData.get(k) as string | null) ?? null;
  const values = { category: get("category") ?? "", subject: get("subject") ?? "", body: get("body") ?? "", contactPhone: get("contactPhone") ?? "" };
  const r = parseHelpForm(get);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const made = await createHelpRequest(sdb, school.id, user.id, r.value);
  revalidatePath("/admin/help");
  return { created: { id: made.id, number: made.number }, at: Date.now() };
}

export type ReplyState = { error?: "empty" | "closed" | "notFound" | "forbidden" | "status"; done?: boolean; at?: number };

export async function replyHelpAction(_prev: ReplyState, formData: FormData): Promise<ReplyState> {
  const user = await schoolAdmin();
  if (!user) return { error: "forbidden", at: Date.now() };
  const id = Number(formData.get("id"));
  const body = parseReply(formData.get("body") as string | null);
  if (!body) return { error: "empty", at: Date.now() };
  const { sdb } = await getSchoolDb();
  const r = await replyAsSchool(sdb, Number.isInteger(id) ? id : 0, user.id, body);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(`/admin/help/${id}`);
  return { done: true, at: Date.now() };
}

export async function answerHelpAction(_prev: ReplyState, formData: FormData): Promise<ReplyState> {
  const user = await assertPermission("super.manage");
  const id = Number(formData.get("id"));
  const status = parseStatus(formData.get("status") as string | null);
  if (!status) return { error: "status", at: Date.now() };
  const raw = ((formData.get("body") as string | null) ?? "").trim();
  const body = raw ? parseReply(raw) : null;
  if (raw && !body) return { error: "empty", at: Date.now() };
  const r = await answerAsPlatform(Number.isInteger(id) ? id : 0, user.id, { body, status });
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(`/super/help/${id}`);
  revalidatePath("/super/help");
  return { done: true, at: Date.now() };
}
