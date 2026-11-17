"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { MarkPart, RawMark } from "@/server/services/marks";
import { marksDecisionSms, marksRequestSms, tryAutoSms } from "@/server/sms/auto";
import { MAX_UPLOAD_BYTES } from "./marks-excel";
import { previewMarksUpload, saveMarks, setMarksLocked, type UploadPreview } from "./marks";
import { MAX_SECTION_BYTES, previewSectionUpload, saveSectionUpload, type SectionPreview } from "./section-marks";
import { decideRequest, grantExtension, requestExtension, revokeExtension, setMarksDeadline } from "./marks-time";
import { cleanNote, parseDeadline, parseExtensionForm, parseRequestForm, parseUntil } from "./marks-window";

export type MarksFormState = {
  error?: string;
  rows?: Record<number, { error: string; part: MarkPart }>;
  values?: Record<string, string>;
  changed?: number;
  at?: number;
};

/** One sheet (bound on the page). Fields: ids, `<enrollmentId>:written|mcq|practical`, `<enrollmentId>:absent`. */
export async function saveMarksAction(examId: number, sectionId: number, examSubjectId: number, _prev: MarksFormState, formData: FormData): Promise<MarksFormState> {
  const user = await assertPermission("marks.enter");
  const { school, sdb } = await getSchoolDb();
  const ids = String(formData.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (/^\d+:(written|mcq|practical|absent)$/.test(k)) values[k] = String(v);
  const rows: Record<number, RawMark> = {};
  for (const id of ids) {
    rows[id] = { written: values[`${id}:written`], mcq: values[`${id}:mcq`], practical: values[`${id}:practical`], absent: values[`${id}:absent`] === "1" };
  }
  const r = await saveMarks(sdb, school.id, user, { examId, sectionId, examSubjectId, rows });
  if (!r.ok) return { error: r.error, rows: r.error === "rows" ? r.rows : undefined, values, at: Date.now() };
  revalidatePath(`/admin/exams/${examId}/marks`);
  return { changed: r.changed, at: Date.now() };
}

export async function setMarksLockedAction(examId: number, locked: boolean): Promise<{ error?: string; at?: number }> {
  const user = await assertPermission("exam.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await setMarksLocked(sdb, school.id, examId, locked, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(`/admin/exams/${examId}`);
  revalidatePath(`/admin/exams/${examId}/marks`);
  revalidatePath("/admin/exams");
  revalidatePath("/admin/marks");
  return { at: Date.now() };
}

export type UploadState = { preview?: UploadPreview; fileName?: string; at?: number };

/** Step 1 of an Excel upload: read and check the file, show what would change. Nothing is saved. */
export async function previewMarksUploadAction(examId: number, sectionId: number, examSubjectId: number, _prev: UploadState, formData: FormData): Promise<UploadState> {
  const user = await assertPermission("marks.enter");
  const { sdb } = await getSchoolDb();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { preview: { ok: false, error: "noFile" }, at: Date.now() };
  if (file.size > MAX_UPLOAD_BYTES) return { preview: { ok: false, error: "tooBig" }, at: Date.now() };
  const preview = await previewMarksUpload(sdb, user, { examId, sectionId, examSubjectId }, await file.arrayBuffer());
  return { preview, fileName: file.name.slice(0, 80), at: Date.now() };
}

export type SectionUploadState = { preview?: SectionPreview; saved?: { n: number; subjects: number }; error?: string; fileName?: string; at?: number };

/**
 * A whole section's marks file (bound on the page: exam, section). Fields: file, mode ("check" =
 * nothing saved; "save" = checked again, then saved subject by subject when it has no problems).
 */
export async function sectionMarksUploadAction(examId: number, sectionId: number, _prev: SectionUploadState, formData: FormData): Promise<SectionUploadState> {
  const user = await assertPermission("marks.enter");
  const { school, sdb } = await getSchoolDb();
  const at = Date.now();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { preview: { ok: false, error: "notExcel" }, error: "noFile", at };
  if (file.size > MAX_SECTION_BYTES) return { preview: { ok: false, error: "tooBig" }, at };
  const fileName = file.name.slice(0, 80);
  if (formData.get("mode") !== "save") return { preview: await previewSectionUpload(sdb, user, examId, sectionId, await file.arrayBuffer()), fileName, at };
  const r = await saveSectionUpload(sdb, school.id, user, examId, sectionId, await file.arrayBuffer());
  if (!r.ok) return { preview: r.preview, error: r.error, fileName, at };
  revalidatePath(`/admin/exams/${examId}/marks`);
  return { saved: { n: r.saved, subjects: r.subjects }, fileName, at };
}

export type MarksTimeState = { errors?: Record<string, string>; values?: Record<string, string>; done?: boolean; at?: number };

const refreshTime = (examId: number) => {
  revalidatePath(`/admin/exams/${examId}`);
  revalidatePath(`/admin/exams/${examId}/marks`);
  revalidatePath("/admin/marks");
};

/** ADMIN: the exam's marks deadline. Field: deadline (Dhaka time, "" = none). */
export async function setMarksDeadlineAction(examId: number, _prev: MarksTimeState, formData: FormData): Promise<MarksTimeState> {
  const user = await assertPermission("exam.manage");
  const { school, sdb } = await getSchoolDb();
  const values = { deadline: String(formData.get("deadline") ?? "") };
  const p = parseDeadline(values.deadline);
  if (!p.ok) return { errors: { deadline: p.error }, values, at: Date.now() };
  const r = await setMarksDeadline(sdb, school.id, examId, p.deadline, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refreshTime(examId);
  return { done: true, values, at: Date.now() };
}

/** ADMIN: let one teacher enter marks after the deadline. Fields: staffId, sheet, until, reason. */
export async function grantExtensionAction(examId: number, _prev: MarksTimeState, formData: FormData): Promise<MarksTimeState> {
  const user = await assertPermission("exam.manage");
  const { school, sdb } = await getSchoolDb();
  const values = Object.fromEntries(["staffId", "sheet", "until", "reason"].map((k) => [k, String(formData.get(k) ?? "")]));
  const p = parseExtensionForm(values, new Date());
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await grantExtension(sdb, school.id, examId, p.data, user.id);
  if (!r.ok) return { errors: r.errors, values, at: Date.now() };
  refreshTime(examId);
  return { done: true, at: Date.now() };
}

/** ADMIN: take an extension back. Field: id. */
export async function revokeExtensionAction(examId: number, _prev: { error?: string; at?: number }, formData: FormData): Promise<{ error?: string; at?: number }> {
  const user = await assertPermission("exam.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await revokeExtension(sdb, school.id, examId, Number(formData.get("id")), user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  refreshTime(examId);
  return { at: Date.now() };
}

/** A teacher: ask the admin for an extension from a closed sheet (bound: exam, section, exam subject). Fields: reason, all. */
export async function requestExtensionAction(examId: number, sectionId: number, examSubjectId: number, _prev: MarksTimeState, formData: FormData): Promise<MarksTimeState> {
  const user = await assertPermission("marks.enter");
  const { school, sdb } = await getSchoolDb();
  const values = { reason: String(formData.get("reason") ?? ""), all: formData.get("all") === "on" ? "on" : "" };
  const p = parseRequestForm(values);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await requestExtension(sdb, school.id, user, examId, { sectionId, examSubjectId }, p.data);
  if (!r.ok) return { errors: { form: r.error }, values, at: Date.now() };
  // the admins hear of it by SMS (when the school has it on); a problem there never undoes the request
  await tryAutoSms(() => marksRequestSms(sdb, school, r.requestId));
  refreshTime(examId);
  revalidatePath("/admin");
  return { done: true, at: Date.now() };
}

/** ADMIN: approve (field until) or decline (field note) a waiting request. Field decision: approve | decline. */
export async function decideRequestAction(examId: number, requestId: number, _prev: MarksTimeState, formData: FormData): Promise<MarksTimeState> {
  const user = await assertPermission("exam.manage");
  const { school, sdb } = await getSchoolDb();
  const values = { decision: String(formData.get("decision") ?? ""), until: String(formData.get("until") ?? ""), note: String(formData.get("note") ?? "") };
  let r: Awaited<ReturnType<typeof decideRequest>>;
  if (values.decision === "approve") {
    const u = parseUntil(values.until, new Date());
    if (!u.ok) return { errors: { until: u.error }, values, at: Date.now() };
    r = await decideRequest(sdb, school.id, examId, requestId, { approve: true, until: u.until }, user.id);
  } else if (values.decision === "decline") {
    r = await decideRequest(sdb, school.id, examId, requestId, { approve: false, note: cleanNote(values.note) }, user.id);
  } else {
    return { errors: { form: "decision" }, values, at: Date.now() };
  }
  if (!r.ok) return { errors: { form: r.error }, values, at: Date.now() };
  await tryAutoSms(() => marksDecisionSms(sdb, school, requestId)); // the teacher hears the answer
  refreshTime(examId);
  revalidatePath("/admin");
  return { done: true, at: Date.now() };
}
