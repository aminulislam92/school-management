"use server";

// Choosing the children (T6.11): the office (admission.manage); admitting them as students also
// needs student.write. Each action is bound to its class (seat) or application id; the service
// checks it belongs to this school (sdb). SMS problems never undo a saved change.
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { toDhakaYmd, ymdOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { SchoolDb } from "@/server/db/school-db";
import { admissionExamSms, admissionResultSms, receiptSms, tryAutoSms } from "@/server/sms/auto";
import { setAdmitFeeOnline } from "./admission-fee";
import type { AutoSms } from "@/server/sms/auto-text";
import { giveExamRolls, saveExamRooms, saveExamSchedule, saveExamSubjects } from "./admission-exam";
import { dhakaLocalInput, ExamScheduleInput } from "./admission-schema";
import { calledAdmitBy, parseAdmitBy } from "@/server/services/admission-deadline";
import { admitSelected, callNextWaiting, cancelSelected, lapseAndCall, publishResult, runSelection, saveExamMarks, setSeatAdmitBy, undoSelection, type AdmitOutcome, type Called, type MarkEntry } from "./selection";

export type SelectState = {
  error?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
  done?: boolean;
  counts?: Record<string, number>;
  sms?: AutoSms;
  outcomes?: AdmitOutcome[];
  at?: number;
};

async function office(alsoAdmit = false) {
  const user = await assertPermission("admission.manage");
  if (alsoAdmit) await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  return { user, school, sdb };
}

const refresh = () => revalidatePath("/admin/admission", "layout");
const now = () => Date.now();

async function schoolForSms(schoolId: number) {
  return db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { id: true, nameBn: true, nameEn: true, phone: true } });
}

/** Marks typed for each accepted child: `marks_<id>` and the `absent_<id>` box. */
export async function saveExamMarksAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const ids = String(formData.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  // T10.7: with subjects, `sub_<id>_<i>` for each subject (the service works out the total)
  const n = Math.min(Math.max(Number(formData.get("subjects") ?? 0) || 0, 0), 10);
  const entries: MarkEntry[] = ids.map((id) => ({
    id,
    marks: String(formData.get(`marks_${id}`) ?? ""),
    absent: formData.get(`absent_${id}`) === "on",
    subjects: Array.from({ length: n }, (_, i) => String(formData.get(`sub_${id}_${i}`) ?? "")),
  }));
  const values = Object.fromEntries(
    entries.flatMap((e) => [[`marks_${e.id}`, e.marks], [`absent_${e.id}`, e.absent ? "on" : ""], ...(e.subjects ?? []).map((m, i) => [`sub_${e.id}_${i}`, m])]),
  );
  const r = await saveExamMarks(sdb, school.id, seatId, entries, user.id);
  if (!r.ok)
    return {
      error: r.error,
      errors: r.errors ? Object.fromEntries(Object.entries(r.errors).map(([k, v]) => [k.includes("_") ? `sub_${k}` : `marks_${k}`, v])) : undefined,
      values,
      at: now(),
    };
  refresh();
  return { done: true, at: now() };
}

export async function runSelectionAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const raw = String(formData.get("waitlist") ?? "").trim().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const waitlist = raw === "" ? 0 : Number(raw);
  const r = await runSelection(sdb, school.id, seatId, waitlist, user.id);
  if (!r.ok) return { error: r.error, values: { waitlist: raw }, at: now() };
  refresh();
  return { done: true, counts: r.counts, at: now() };
}

export async function undoSelectionAction(seatId: number): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const r = await undoSelection(sdb, school.id, seatId, user.id);
  if (!r.ok) return { error: r.error, at: now() };
  refresh();
  return { done: true, at: now() };
}

/** Everyone gets one SMS with their result (the refKey keeps it to one, so "send again" only fills gaps). */
async function tellResults(sdb: SchoolDb, schoolId: number, seatId: number): Promise<AutoSms> {
  const seat = await sdb.admissionSeat.findUnique({ where: { id: seatId }, select: { resultAt: true, class: { select: { nameBn: true, nameEn: true } } } });
  if (!seat?.resultAt) return { status: "nothing" };
  const apps = await sdb.admissionApplication.findMany({
    where: { seatId, status: { in: ["SELECTED", "WAITING", "NOT_SELECTED", "ADMITTED"] }, meritPos: { not: null } },
    orderBy: { meritPos: "asc" },
    select: { id: true, appNo: true, phone: true, status: true, admitBy: true },
  });
  // unranked (absent, no GPA) are NOT_SELECTED without a place: they get the same "not selected"
  const unranked = await sdb.admissionApplication.findMany({ where: { seatId, status: "NOT_SELECTED", meritPos: null, decisionNote: null }, select: { id: true, appNo: true, phone: true, status: true, admitBy: true } });
  let place = 0;
  const items = [...apps, ...unranked]
    .filter((a) => a.status !== "ADMITTED")
    .map((a) => ({
      to: a.phone, appNo: a.appNo, kind: a.status as "SELECTED" | "WAITING" | "NOT_SELECTED", place: a.status === "WAITING" ? ++place : null,
      refKey: `adm-result-${a.id}`, admitBy: a.status === "SELECTED" && a.admitBy ? ymdOf(a.admitBy) : null,
    }));
  const school = await schoolForSms(schoolId);
  return tryAutoSms(() => admissionResultSms(sdb, school, seat.class, items));
}

export async function publishResultAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);
  const values = { note, admitBy: String(formData.get("admitBy") ?? "") };
  const by = parseAdmitBy(values.admitBy, toDhakaYmd(new Date()));
  if (!by.ok) return { errors: { admitBy: by.error }, values, at: now() };
  const r = await publishResult(sdb, school.id, seatId, note, user.id, new Date(), by.value);
  if (!r.ok) return { error: r.error, values, at: now() };
  const sms = formData.get("sms") === "on" ? await tellResults(sdb, school.id, seatId) : undefined;
  refresh();
  return { done: true, sms, at: now() };
}

export async function resendResultSmsAction(seatId: number): Promise<SelectState> {
  const { school, sdb } = await office();
  const sms = await tellResults(sdb, school.id, seatId);
  refresh();
  return { done: true, sms, at: now() };
}

export async function cancelSelectedAction(applicationId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const reason = String(formData.get("reason") ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (reason.length < 3) return { errors: { reason: "reason" }, at: now() };
  const r = await cancelSelected(sdb, school.id, applicationId, reason, user.id);
  if (!r.ok) return { error: r.error, at: now() };
  refresh();
  return { done: true, at: now() };
}

/** The called children hear they have a seat and their last day. */
async function tellCalled(sdb: SchoolDb, schoolId: number, seatId: number, called: Called[]): Promise<AutoSms> {
  const seat = await sdb.admissionSeat.findUniqueOrThrow({ where: { id: seatId }, select: { class: { select: { nameBn: true, nameEn: true } } } });
  const s = await schoolForSms(schoolId);
  return tryAutoSms(() => admissionResultSms(sdb, s, seat.class, called.map((c) => ({ to: c.phone, appNo: c.appNo, kind: "CALLED" as const, place: null, admitBy: c.admitBy, refKey: `adm-called-${c.applicationId}` }))));
}

/** Field admitBy: the called child's last day (empty = CALLED_DAYS from today). */
export async function callNextAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const today = toDhakaYmd(new Date());
  const raw = String(formData.get("admitBy") ?? "");
  const by = parseAdmitBy(raw, today);
  if (!by.ok) return { errors: { admitBy: by.error }, values: { admitBy: raw }, at: now() };
  const r = await callNextWaiting(sdb, school.id, seatId, user.id, new Date(), calledAdmitBy(by.value, today));
  if (!r.ok) return { error: r.error, values: { admitBy: raw }, at: now() };
  const sms = r.called && formData.get("sms") === "on" ? await tellCalled(sdb, school.id, seatId, [r.called]) : undefined;
  refresh();
  return { done: true, sms, values: r.called ? { called: r.called.appNo } : undefined, at: now() };
}

/** The class's last day to get admitted, after publishing. Field: admitBy (empty = none). */
export async function setAdmitByAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const raw = String(formData.get("admitBy") ?? "");
  const by = parseAdmitBy(raw, toDhakaYmd(new Date()));
  if (!by.ok) return { errors: { admitBy: by.error }, values: { admitBy: raw }, at: now() };
  const r = await setSeatAdmitBy(sdb, school.id, seatId, by.value, user.id);
  if (!r.ok) return { error: r.error, values: { admitBy: raw }, at: now() };
  refresh();
  return { done: true, counts: { moved: r.moved ?? 0 }, at: now() };
}

/** Those past their last day off the list, as many called from the waiting list. Fields: admitBy, sms. */
export async function lapseAndCallAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const today = toDhakaYmd(new Date());
  const raw = String(formData.get("admitBy") ?? "");
  const by = parseAdmitBy(raw, today);
  if (!by.ok) return { errors: { admitBy: by.error }, values: { admitBy: raw }, at: now() };
  const t = await getTranslations("admissionSelect");
  const r = await lapseAndCall(sdb, school.id, seatId, t("lapsedNote"), calledAdmitBy(by.value, today), user.id, today);
  if (!r.ok) return { error: r.error, values: { admitBy: raw }, at: now() };
  const sms = r.called?.length && formData.get("sms") === "on" ? await tellCalled(sdb, school.id, seatId, r.called) : undefined;
  refresh();
  return { done: true, sms, counts: { lapsed: r.lapsed ?? 0, called: r.called?.length ?? 0 }, at: now() };
}

export async function admitSelectedAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office(true);
  const sectionId = Number(formData.get("sectionId"));
  const r = await admitSelected(sdb, school.id, seatId, Number.isInteger(sectionId) ? sectionId : 0, user.id);
  if (!r.ok) return { error: r.error, at: now() };
  // T10.3: a receipt made from an admission fee paid online goes to the guardian like any other
  const s = await schoolForSms(school.id);
  for (const o of r.outcomes ?? []) if (o.ok && o.receiptId) await tryAutoSms(() => receiptSms(sdb, s, o.receiptId!));
  refresh();
  revalidatePath("/admin/students");
  revalidatePath("/admin/fees", "layout");
  return { done: true, outcomes: r.outcomes, at: now() };
}

/** T10.3: the chosen pay the class's one-time fees online from their copy. Field: on ("1" / ""). */
export async function setAdmitFeeOnlineAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const r = await setAdmitFeeOnline(sdb, school.id, seatId, formData.get("on") === "1", user.id);
  if (!r.ok) return { error: r.error, at: now() };
  refresh();
  revalidatePath("/admission", "layout");
  return { done: true, at: now() };
}

// ── The admission test (EXAM classes) ─────────────────────────────────

export async function saveExamScheduleAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const raw = { examAt: String(formData.get("examAt") ?? ""), examPlace: String(formData.get("examPlace") ?? ""), examNote: String(formData.get("examNote") ?? "") };
  const parsed = ExamScheduleInput.safeParse(raw);
  if (!parsed.success) return { errors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])), values: raw, at: now() };
  const r = await saveExamSchedule(sdb, school.id, seatId, parsed.data, user.id);
  if (!r.ok) return { error: r.error, values: raw, at: now() };
  refresh();
  return { done: true, values: { ...raw, examAt: dhakaLocalInput(parsed.data.examAt) }, at: now() };
}

/** T10.7: the test's rooms ("name, seats" a line; empty = none). */
export async function saveExamRoomsAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const rooms = String(formData.get("rooms") ?? "").slice(0, 4000);
  const r = await saveExamRooms(sdb, school.id, seatId, rooms, user.id);
  if (!r.ok) return { error: r.line ? `${r.error}:${r.line}` : r.error, values: { rooms }, at: now() };
  refresh();
  return { done: true, values: { rooms }, at: now() };
}

/** T10.7: the test's subjects ("name, full marks" a line; empty = the total only). */
export async function saveExamSubjectsAction(seatId: number, _prev: SelectState, formData: FormData): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const subjects = String(formData.get("examSubjects") ?? "").slice(0, 2000);
  const r = await saveExamSubjects(sdb, school.id, seatId, subjects, user.id);
  if (!r.ok) return { error: r.line ? `${r.error}:${r.line}` : r.error, values: { examSubjects: subjects }, at: now() };
  refresh();
  return { done: true, values: { examSubjects: subjects }, at: now() };
}

export async function giveExamRollsAction(seatId: number): Promise<SelectState> {
  const { user, school, sdb } = await office();
  const r = await giveExamRolls(sdb, school.id, seatId, user.id);
  if (!r.ok) return { error: r.error, at: now() };
  refresh();
  return { done: true, counts: { given: r.given ?? 0, from: r.from ?? 0, to: r.to ?? 0 }, at: now() };
}

/** Every child with a roll: when, where, their roll (a changed date or place goes again to all). */
export async function examSmsAction(seatId: number): Promise<SelectState> {
  const { school, sdb } = await office();
  const seat = await sdb.admissionSeat.findUnique({ where: { id: seatId }, select: { selection: true, examAt: true, examPlace: true, resultAt: true, class: { select: { nameBn: true, nameEn: true } } } });
  if (!seat || seat.selection !== "EXAM") return { error: "notExam", at: now() };
  if (!seat.examAt || !seat.examPlace) return { error: "noSchedule", at: now() };
  if (seat.resultAt) return { error: "published", at: now() };
  const apps = await sdb.admissionApplication.findMany({
    where: { seatId, examRoll: { not: null }, status: { in: ["PAID", "SELECTED", "WAITING", "NOT_SELECTED"] } },
    orderBy: { examRoll: "asc" },
    select: { id: true, phone: true, examRoll: true },
  });
  if (apps.length === 0) return { error: "noRolls", at: now() };
  const s = await schoolForSms(school.id);
  const sms = await tryAutoSms(() =>
    admissionExamSms(sdb, s, seat.class, { at: seat.examAt!, place: seat.examPlace! }, apps.map((a) => ({ to: a.phone, applicationId: a.id, roll: a.examRoll! }))),
  );
  refresh();
  return { done: true, sms, at: now() };
}
