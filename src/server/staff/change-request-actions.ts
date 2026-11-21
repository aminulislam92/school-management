"use server";

// T11.5: a staff member asks to change their own profile (profile.own — the staff row is the one of
// their own login, never an id from the form); the office decides (staff.manage). SMS problems
// never undo a saved request or decision.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { profileDecisionSms, profileRequestSms, tryAutoSms } from "@/server/sms/auto";
import { askChange, decideChange, ownStaff, withdrawChange, type ChangeOp } from "./change-requests";
import type { ProfileState } from "./profile-actions";

const now = () => Date.now();

async function me() {
  const user = await assertPermission("profile.own");
  const { school, sdb } = await getSchoolDb();
  const staff = await ownStaff(sdb, user.id);
  return { user, school, sdb, staff };
}

const asStrings = (f: FormData) => Object.fromEntries([...f.entries()].filter(([k, v]) => !k.startsWith("$") && typeof v === "string").map(([k, v]) => [k, String(v)]));

async function ask(kind: "CONTACT" | "ADDRESS" | "EDUCATION" | "TRAINING", op: ChangeOp, rowId: number, formData: FormData | null): Promise<ProfileState> {
  const { user, school, sdb, staff } = await me();
  const values = formData ? asStrings(formData) : {};
  if (!staff?.isActive) return { errors: { form: "noStaff" }, values, at: now() };
  const r = await askChange(sdb, school.id, staff.id, user.id, kind, op, rowId || null, values);
  if (!r.ok) return { errors: r.errors, values, at: now() };
  await tryAutoSms(() => profileRequestSms(sdb, school, r.id));
  revalidatePath("/admin/my-profile");
  return { saved: "requested", values: op === "add" ? {} : values, at: now() };
}

export async function askContactAction(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  return ask("CONTACT", "set", 0, formData);
}

export async function askAddressAction(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  return ask("ADDRESS", "set", 0, formData);
}

/** A line of the exams passed / trainings: rowId 0 adds one. Bound: askRowAction.bind(null, kind, rowId). */
export async function askRowAction(kind: "education" | "training", rowId: number, _prev: ProfileState, formData: FormData): Promise<ProfileState> {
  if (kind !== "education" && kind !== "training") return { errors: { form: "notFound" }, at: now() };
  return ask(kind === "education" ? "EDUCATION" : "TRAINING", rowId ? "edit" : "add", rowId, formData);
}

export async function askRemoveRowAction(kind: "education" | "training", rowId: number): Promise<ProfileState> {
  if (kind !== "education" && kind !== "training") return { errors: { form: "notFound" }, at: now() };
  return ask(kind === "education" ? "EDUCATION" : "TRAINING", "remove", rowId, null);
}

export async function withdrawChangeAction(requestId: number): Promise<ProfileState> {
  const { user, school, sdb, staff } = await me();
  if (!staff) return { errors: { form: "noStaff" }, at: now() };
  const r = await withdrawChange(sdb, school.id, staff.id, requestId, user.id);
  revalidatePath("/admin/my-profile");
  return r.ok ? { saved: "saved", at: now() } : { errors: { form: "notFound" }, at: now() };
}

/** The office: approve (or decline with a reason). Bound: decideChangeAction.bind(null, requestId). */
export async function decideChangeAction(requestId: number, _prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await assertPermission("staff.manage");
  const { school, sdb } = await getSchoolDb();
  const approve = formData.get("decision") === "approve";
  const note = String(formData.get("note") ?? "").replace(/\s+/g, " ").trim().slice(0, 300) || null;
  const r = await decideChange(sdb, school.id, requestId, approve, note, user.id);
  if (!r.ok) return { errors: r.errors, values: { note: note ?? "" }, at: now() };
  await tryAutoSms(() => profileDecisionSms(sdb, school, requestId));
  revalidatePath("/admin/staff", "layout");
  return { saved: "saved", at: now() };
}
