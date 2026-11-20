"use server";

// Staff leave (T8). leave.apply: anyone on the staff, for themselves. leave.approve: the admin —
// leave types, deciding, applying for someone, taking an approved leave back. The plan module
// is checked inside assertPermission (leave → attendance).
import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import type { RowActionState } from "@/server/academic/class-actions";
import { assertPermission } from "@/server/auth/dal";
import { leaveDecisionSms, leaveRequestSms, tryAutoSms } from "@/server/sms/auto";
import {
  applyLeave, cancelLeave, cleanLeaveNote, decideLeave, deleteLeaveType, LEAVE_FIELDS, LEAVE_TYPE_FIELDS,
  parseLeaveForm, parseLeaveTypeForm, revokeLeave, saveLeaveOpenings, saveLeaveType, setLeaveTypeActive, staffOfUser,
} from "./leave";

export type LeaveTypeFormState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: boolean; at?: number };
export type LeaveFormState = {
  errors?: Record<string, string>;
  values?: Record<string, string>;
  /** Saved: school days counted, days past the yearly quota, approved at once (admin). */
  done?: { days: number; over: number; approved: boolean };
  at?: number;
};
export type DecideState = { error?: string; over?: number; done?: "APPROVED" | "DECLINED"; at?: number };
export type OpeningState = { error?: string; values?: Record<string, string>; changed?: number; at?: number };

function refresh() {
  for (const p of ["/admin/leave", "/admin/leave/requests", "/admin/leave/balances", "/admin/leave/types", "/admin/staff/attendance", "/admin"]) revalidatePath(p);
  revalidatePath("/admin/leave/register/[staffId]", "page");
}
const today = () => toDhakaYmd(new Date());
const read = (fd: FormData, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, String(fd.get(k) ?? "")]));

// ── Leave types (admin) ───────────────────────────────────────────────────

async function admin() {
  const user = await assertPermission("leave.approve");
  const { school, sdb } = await getSchoolDb();
  return { user, school, sdb };
}

/** Add (id = null, bound on the page) or edit a leave type. */
export async function saveLeaveTypeAction(id: number | null, _prev: LeaveTypeFormState, formData: FormData): Promise<LeaveTypeFormState> {
  const { user, school, sdb } = await admin();
  const values = read(formData, LEAVE_TYPE_FIELDS);
  const p = parseLeaveTypeForm(values);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await saveLeaveType(sdb, school.id, id, p.data, user.id);
  if (!r.ok) return { errors: { [r.field ?? "form"]: r.error }, values, at: Date.now() };
  refresh();
  return { saved: true, values: id ? values : { nameBn: "", nameEn: "", daysPerYear: "", sortOrder: "", prorateFirstYear: "" }, at: Date.now() };
}

export async function setLeaveTypeActiveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, school, sdb } = await admin();
  const r = await setLeaveTypeActive(sdb, school.id, Number(formData.get("id")), formData.get("active") === "1", user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  refresh();
  return { at: Date.now() };
}

export async function deleteLeaveTypeAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, school, sdb } = await admin();
  const r = await deleteLeaveType(sdb, school.id, Number(formData.get("id")), user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  refresh();
  return { at: Date.now() };
}

// ── Applying ──────────────────────────────────────────────────────────────

/** A staff member applies for themselves. Fields: typeId, from, to, reason. The admins hear by SMS. */
export async function applyLeaveAction(_prev: LeaveFormState, formData: FormData): Promise<LeaveFormState> {
  const user = await assertPermission("leave.apply");
  const { school, sdb } = await getSchoolDb();
  const values = read(formData, LEAVE_FIELDS);
  const me = await staffOfUser(sdb, user.id);
  if (!me) return { errors: { form: "noStaff" }, values, at: Date.now() };
  const p = parseLeaveForm(values, today());
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await applyLeave(sdb, school.id, user.id, me.id, p.data, { today: today() });
  if (!r.ok) return { errors: { [r.field ?? "form"]: r.error }, values, at: Date.now() };
  await tryAutoSms(() => leaveRequestSms(sdb, school, r.id)); // a problem there never undoes the request
  refresh();
  return { done: { days: r.days, over: r.over, approved: false }, at: Date.now() };
}

/** The admin applies for a staff member. Fields: staffId, typeId, from, to, reason, approveNow, note. */
export async function applyForStaffAction(_prev: LeaveFormState, formData: FormData): Promise<LeaveFormState> {
  const { user, school, sdb } = await admin();
  const values = read(formData, [...LEAVE_FIELDS, "staffId", "approveNow", "note"]);
  const staffId = Number(values.staffId);
  const p = parseLeaveForm(values, today(), true);
  const errors = p.ok ? {} : { ...p.errors };
  if (!Number.isInteger(staffId) || staffId <= 0) errors.staffId = "staff";
  if (!p.ok || Object.keys(errors).length) return { errors, values, at: Date.now() };
  const approveNow = values.approveNow === "on";
  const r = await applyLeave(sdb, school.id, user.id, staffId, p.data, { approveNow, note: cleanLeaveNote(values.note), today: today() });
  if (!r.ok) return { errors: { [r.field ?? "form"]: r.error }, values, at: Date.now() };
  if (approveNow) await tryAutoSms(() => leaveDecisionSms(sdb, school, r.id)); // the staff member hears of it
  refresh();
  return { done: { days: r.days, over: r.over, approved: r.approved }, at: Date.now() };
}

/** The applicant takes a request back. Field: id. */
export async function cancelLeaveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("leave.apply");
  const { school, sdb } = await getSchoolDb();
  const r = await cancelLeave(sdb, school.id, Number(formData.get("id")), user.id, today());
  if (!r.ok) return { error: r.error, at: Date.now() };
  refresh();
  return { at: Date.now() };
}

// ── Deciding (admin) ──────────────────────────────────────────────────────

/** Approve or decline a waiting request (bound: id). Fields: decision (approve | decline), note. */
export async function decideLeaveAction(requestId: number, _prev: DecideState, formData: FormData): Promise<DecideState> {
  const { user, school, sdb } = await admin();
  const decision = String(formData.get("decision") ?? "");
  if (decision !== "approve" && decision !== "decline") return { error: "decision", at: Date.now() };
  const approve = decision === "approve";
  const r = await decideLeave(sdb, school.id, requestId, { approve, note: cleanLeaveNote(String(formData.get("note") ?? "")) }, user.id, today());
  if (!r.ok) return { error: r.error, at: Date.now() };
  await tryAutoSms(() => leaveDecisionSms(sdb, school, requestId)); // the staff member hears the answer
  refresh();
  return { done: approve ? "APPROVED" : "DECLINED", over: r.over, at: Date.now() };
}

/** Take an approved leave back. Fields: id, note. */
export async function revokeLeaveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, school, sdb } = await admin();
  const r = await revokeLeave(sdb, school.id, Number(formData.get("id")), cleanLeaveNote(String(formData.get("note") ?? "")), user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  refresh();
  return { at: Date.now() };
}

/**
 * The "জের" on the register (bound: staff, year): days of each type already taken that year
 * before the school used the app. Fields: `t:<typeId>` (empty = 0), note.
 */
export async function saveLeaveOpeningsAction(staffId: number, year: number, _prev: OpeningState, formData: FormData): Promise<OpeningState> {
  const { user, school, sdb } = await admin();
  const values: Record<string, string> = {};
  const days: Record<number, number> = {};
  for (const [k, v] of formData.entries()) {
    if (!/^t:\d+$/.test(k)) continue;
    const raw = String(v).trim();
    values[k] = raw;
    const digits = raw.replace(/[০-৯]/g, (c) => String("০১২৩৪৫৬৭৮৯".indexOf(c)));
    if (!/^\d{0,3}$/.test(digits)) return { error: "openingDays", values, at: Date.now() };
    days[Number(k.slice(2))] = digits === "" ? 0 : Number(digits);
  }
  values.note = String(formData.get("note") ?? "");
  const r = await saveLeaveOpenings(sdb, school.id, staffId, year, days, cleanLeaveNote(values.note), user.id);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  refresh();
  return { changed: r.changed ?? 0, at: Date.now() };
}
