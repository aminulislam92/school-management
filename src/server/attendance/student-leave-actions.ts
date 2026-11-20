"use server";

// Student leave (T8.6). portal.leave: a guardian, for the child chosen in the portal.
// studentLeave.decide: the class teacher (own sections, checked in student-leave.ts) or the
// admin — decide, take back, write one for a guardian. The plan modules are checked inside
// assertPermission (portal / attendance) and requirePortal("attendance").
import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import type { RowActionState } from "@/server/academic/class-actions";
import { assertPermission } from "@/server/auth/dal";
import { requirePortal } from "@/server/portal/children";
import { cancelAbsenceSms, studentLeaveDecisionSms, studentLeaveRequestSms, tryAutoSms } from "@/server/sms/auto";
import {
  applyStudentLeave, cancelStudentLeave, cleanLeaveNote, decideStudentLeave, deciderSections, enrollmentByCode, parseStudentLeaveForm,
  revokeStudentLeave, STUDENT_LEAVE_FIELDS,
} from "./student-leave";

export type StudentLeaveFormState = {
  errors?: Record<string, string>;
  values?: Record<string, string>;
  done?: { days: number; approved: boolean };
  at?: number;
};
export type StudentDecideState = { error?: string; done?: "APPROVED" | "DECLINED"; at?: number };

function refresh() {
  for (const p of ["/portal/leave", "/portal/attendance", "/admin/student-leave", "/admin/attendance", "/admin/attendance/report", "/admin"]) revalidatePath(p);
}
const today = () => toDhakaYmd(new Date());
const read = (fd: FormData, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, String(fd.get(k) ?? "")]));

// ── The guardian (portal) ─────────────────────────────────────────────────

/** Apply for the chosen child. Fields: from, to, reason. The class teacher hears by SMS. */
export async function applyChildLeaveAction(_prev: StudentLeaveFormState, formData: FormData): Promise<StudentLeaveFormState> {
  const user = await assertPermission("portal.leave");
  const p = await requirePortal("attendance");
  const values = read(formData, STUDENT_LEAVE_FIELDS);
  if (!p.child?.enrollmentId) return { errors: { form: "noChild" }, values, at: Date.now() };
  const parsed = parseStudentLeaveForm(values, today());
  if (!parsed.ok) return { errors: parsed.errors, values, at: Date.now() };
  const r = await applyStudentLeave(p.sdb, p.school.id, user.id, p.child.enrollmentId, parsed.data, { sections: null, today: today() });
  if (!r.ok) return { errors: { [r.field === "student" ? "form" : (r.field ?? "form")]: r.error }, values, at: Date.now() };
  await tryAutoSms(() => studentLeaveRequestSms(p.sdb, p.school, r.id));
  refresh();
  return { done: { days: r.days, approved: false }, at: Date.now() };
}

/** Take back a request of the chosen child. Field: id. */
export async function cancelChildLeaveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const user = await assertPermission("portal.leave");
  const p = await requirePortal("attendance");
  if (!p.child) return { error: "notFound", at: Date.now() };
  const r = await cancelStudentLeave(p.sdb, p.school.id, Number(formData.get("id")), p.child.studentId, user.id, today());
  if (!r.ok) return { error: r.error, at: Date.now() };
  refresh();
  return { at: Date.now() };
}

// ── Class teacher and admin ───────────────────────────────────────────────

async function decider() {
  const user = await assertPermission("studentLeave.decide");
  const { school, sdb } = await getSchoolDb();
  return { user, school, sdb };
}

/** Write one for a guardian. Fields: studentCode, from, to, reason, approveNow, note. */
export async function applyForStudentAction(_prev: StudentLeaveFormState, formData: FormData): Promise<StudentLeaveFormState> {
  const { user, school, sdb } = await decider();
  const values = read(formData, [...STUDENT_LEAVE_FIELDS, "studentCode", "approveNow", "note"]);
  const parsed = parseStudentLeaveForm(values, today(), true);
  const errors: Record<string, string> = parsed.ok ? {} : { ...parsed.errors };
  const e = values.studentCode.trim() ? await enrollmentByCode(sdb, values.studentCode) : null;
  if (!e) errors.studentCode = "student";
  if (!parsed.ok || !e) return { errors, values, at: Date.now() };
  const approveNow = values.approveNow === "on";
  const r = await applyStudentLeave(sdb, school.id, user.id, e.id, parsed.data, { sections: await deciderSections(sdb, user), approveNow, note: cleanLeaveNote(values.note), today: today() });
  if (!r.ok) return { errors: { [r.field === "student" ? "studentCode" : (r.field ?? "form")]: r.error }, values, at: Date.now() };
  if (approveNow) {
    await tryAutoSms(async () => {
      await cancelAbsenceSms(sdb, school.id, e.id, r.marked);
      return studentLeaveDecisionSms(sdb, school, r.id);
    });
  }
  refresh();
  return { done: { days: r.days, approved: r.approved }, at: Date.now() };
}

/** Approve or decline (bound: id). Fields: decision (approve | decline), note. */
export async function decideStudentLeaveAction(requestId: number, _prev: StudentDecideState, formData: FormData): Promise<StudentDecideState> {
  const { user, school, sdb } = await decider();
  const decision = String(formData.get("decision") ?? "");
  if (decision !== "approve" && decision !== "decline") return { error: "decision", at: Date.now() };
  const approve = decision === "approve";
  const r = await decideStudentLeave(sdb, school.id, user, requestId, { approve, note: cleanLeaveNote(String(formData.get("note") ?? "")) }, today());
  if (!r.ok) return { error: r.error, at: Date.now() };
  await tryAutoSms(async () => {
    if (approve) await cancelAbsenceSms(sdb, school.id, r.enrollmentId, r.marked); // "absent" SMS still waiting for those days
    return studentLeaveDecisionSms(sdb, school, requestId); // the guardian hears the answer
  });
  refresh();
  return { done: approve ? "APPROVED" : "DECLINED", at: Date.now() };
}

/** Take an approved leave back. Fields: id, note. */
export async function revokeStudentLeaveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, school, sdb } = await decider();
  const r = await revokeStudentLeave(sdb, school.id, user, Number(formData.get("id")), cleanLeaveNote(String(formData.get("note") ?? "")));
  if (!r.ok) return { error: r.error, at: Date.now() };
  refresh();
  return { at: Date.now() };
}
