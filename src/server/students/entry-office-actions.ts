"use server";
// T28, the office's side: /admin/students/collect — switch a class's form on or off, type a paper
// form, correct, send back, approve. Whoever may admit students (student.write).
import { revalidatePath } from "next/cache";
import { isYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parsePerDevice } from "./entry-guard";
import { approveEntries, type ApproveOutcome, decideEntry, formById, rejectEntries, renewFormCode, setClassForm, setDeviceLimit, setPhoneCheck, submitEntry, updateEntry } from "./entries";
import type { EntryState } from "./entry-actions";
import { APPROVE_MAX, entryValues } from "./entry-schema";

export type CollectState = { error?: string; done?: boolean; at?: number };
export type ApproveState = { outcomes?: ApproveOutcome[]; error?: string; at?: number };

const refresh = () => revalidatePath("/admin/students", "layout");

export async function setClassFormAction(sessionId: number, classId: number, _prev: CollectState, f: FormData): Promise<CollectState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const closesOn = String(f.get("closesOn") ?? "").trim();
  if (closesOn && !isYmd(closesOn)) return { error: "date", at: Date.now() };
  const r = await setClassForm(sdb, school.id, { sessionId, classId, isOpen: f.get("to") !== "off", closesOn: closesOn || null }, user.id);
  refresh();
  return r.ok ? { done: true, at: Date.now() } : { error: r.error, at: Date.now() };
}

export async function renewFormCodeAction(formId: number): Promise<void> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  await renewFormCode(sdb, school.id, formId, user.id);
  refresh();
}

/** Ticked rows `e`, each with the section and roll in its boxes: `section_<id>`, `roll_<id>`. */
export async function approveEntriesAction(formId: number, _prev: ApproveState, f: FormData): Promise<ApproveState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const ids = [...new Set(f.getAll("e").map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) return { error: "nobody", at: Date.now() };
  if (ids.length > APPROVE_MAX) return { error: "tooManyPicked", at: Date.now() };
  const form = await formById(sdb, formId);
  if (!form) return { error: "notFound", at: Date.now() };
  const picks = ids.map((id) => ({ id, sectionId: String(f.get(`section_${id}`) ?? ""), roll: String(f.get(`roll_${id}`) ?? "") }));
  const outcomes = await approveEntries(sdb, school.id, form, picks, user.id, new Date());
  refresh();
  return { outcomes, at: Date.now() };
}

export async function decideEntryAction(formId: number, id: number, _prev: CollectState, f: FormData): Promise<CollectState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const to = f.get("to");
  if (to !== "RETURNED" && to !== "REJECTED" && to !== "PENDING") return { error: "form", at: Date.now() };
  const r = await decideEntry(sdb, school.id, formId, id, to, String(f.get("note") ?? ""), user.id, new Date());
  refresh();
  return r.ok ? { done: true, at: Date.now() } : { error: r.error, at: Date.now() };
}

const typed = (f: FormData) => ({ values: entryValues(f), photo: String(f.get("photo") ?? "") });

/** A paper form typed by the office; works while the class's form is off too. */
export async function officeEntryAction(formId: number, _prev: EntryState, f: FormData): Promise<EntryState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const form = await formById(sdb, formId);
  const t = typed(f);
  if (!form) return { error: "closed", ...t, at: Date.now() };
  const r = await submitEntry(sdb, school.id, form, t.values, t.photo, { userId: user.id }, new Date());
  if (!r.ok) return { error: r.error, errors: r.errors, ...t, at: Date.now() };
  refresh();
  return { entryNo: r.entryNo, token: r.token, at: Date.now() };
}

export async function officeCorrectAction(id: number, _prev: EntryState, f: FormData): Promise<EntryState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const t = typed(f);
  const r = await updateEntry(sdb, school.id, { id }, t.values, t.photo, { userId: user.id }, new Date());
  if (!r.ok) return { error: r.error, errors: r.errors, ...t, at: Date.now() };
  refresh();
  return { entryNo: r.entryNo, token: r.token, at: Date.now() };
}

/** T28.9: the guardian's mobile proved by an SMS code on this class's form, or not. */
export async function setPhoneCheckAction(formId: number, on: boolean): Promise<void> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  await setPhoneCheck(sdb, school.id, formId, on, user.id);
  refresh();
}

export type RejectState = { rejected?: number; error?: string; at?: number };

/** T28.9: the ticked rows `e` turned away together, with one reason. */
export async function rejectEntriesAction(formId: number, _prev: RejectState, f: FormData): Promise<RejectState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const ids = [...new Set(f.getAll("e").map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  const r = await rejectEntries(sdb, school.id, formId, ids, String(f.get("rejectNote") ?? ""), user.id, new Date());
  refresh();
  return r.ok ? { rejected: r.rejected, at: Date.now() } : { error: r.error, at: Date.now() };
}

export type DeviceLimitState = { error?: "limit"; saved?: boolean; value?: string; at?: number };

/** T28.11: entries one phone may send a day on this class's form. */
export async function setDeviceLimitAction(formId: number, _prev: DeviceLimitState, f: FormData): Promise<DeviceLimitState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const raw = String(f.get("perDeviceDay") ?? "").slice(0, 10);
  const n = parsePerDevice(raw);
  if (n === null) return { error: "limit", value: raw, at: Date.now() };
  const r = await setDeviceLimit(sdb, school.id, formId, n, user.id);
  refresh();
  return r.ok ? { saved: true, value: String(n), at: Date.now() } : { error: "limit", value: raw, at: Date.now() };
}
