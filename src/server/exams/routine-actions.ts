"use server";

// The exam routine (T9.2): the usual sitting, dates and own sittings per subject, and publishing
// the routine as a notice (the PDF attached; on the website when ticked).
import { revalidatePath } from "next/cache";
import { getFormatter, getTranslations } from "next-intl/server";
import { dateOnly } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { saveNotice, setAttachment, setPublished } from "@/server/notices/notices";
import { PdfEngineError } from "@/server/pdf/engine";
import { parseRoutineForm, parseSitting } from "@/server/services/exam-routine";
import { examRoutine, saveExamSitting, saveRoutine } from "./routine";
import { examRoutinePdf } from "./routine-pdf";

export type SittingState = { error?: string; values?: Record<string, string>; saved?: boolean; at?: number };
export type RoutineFormState = { errors?: Record<number, string>; values?: Record<string, string>; changed?: number; at?: number };
export type PublishState = { error?: string; noticeId?: number; at?: number };

async function context() {
  const user = await assertPermission("exam.manage");
  const { school, sdb } = await getSchoolDb();
  return { user, school, sdb };
}
const refresh = (examId: number) => {
  revalidatePath(`/admin/exams/${examId}/routine`);
  revalidatePath(`/admin/exams/${examId}`);
  revalidatePath("/portal/exam-routine");
};

/** The exam's usual sitting (bound: exam). Fields: start, end (both empty = none). */
export async function saveExamSittingAction(examId: number, _prev: SittingState, formData: FormData): Promise<SittingState> {
  const { user, school, sdb } = await context();
  const values = { start: String(formData.get("start") ?? ""), end: String(formData.get("end") ?? "") };
  const p = parseSitting(values.start, values.end);
  if (!p.ok) return { error: p.error, values, at: Date.now() };
  const r = await saveExamSitting(sdb, school.id, examId, p.value, user.id);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  refresh(examId);
  return { saved: true, at: Date.now() };
}

/** Dates and sittings, one subject across its classes (bound: exam). Fields: ids, s:<subjectId>:date|start|end|mixedDate|mixedTime. */
export async function saveRoutineAction(examId: number, _prev: RoutineFormState, formData: FormData): Promise<RoutineFormState> {
  const { user, school, sdb } = await context();
  const ids = String(formData.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (/^s:\d+:\w+$/.test(k)) values[k] = String(v);
  const p = parseRoutineForm(values, ids);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await saveRoutine(sdb, school.id, examId, p.changes, user.id);
  if (!r.ok) return { errors: { 0: r.error }, values, at: Date.now() };
  refresh(examId);
  return { changed: r.changed, at: Date.now() };
}

/** Publish the routine as a notice to everyone, its PDF attached (bound: exam). Field: onWebsite. */
export async function publishRoutineNoticeAction(examId: number, _prev: PublishState, formData: FormData): Promise<PublishState> {
  const { user, school, sdb } = await context();
  await assertPermission("notice.manage");
  const t = await getTranslations("examRoutine");
  const format = await getFormatter();
  const data = await examRoutine(sdb, examId);
  if (!data) return { error: "notFound", at: Date.now() };
  if (data.routine.dates.length === 0) return { error: "empty", at: Date.now() };
  let pdf: Buffer;
  try {
    pdf = await examRoutinePdf(data, school);
  } catch (e) {
    if (e instanceof PdfEngineError) return { error: "noEngine", at: Date.now() };
    throw e;
  }
  const first = data.routine.dates[0].date;
  const last = data.routine.dates.at(-1)!.date;
  const day = (ymd: string) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "long", timeZone: "UTC" });
  const n = await saveNotice(sdb, school.id, null, {
    title: t("noticeTitle", { exam: data.exam.name }),
    body: t("noticeBody", { exam: data.exam.name, from: day(first), to: day(last) }),
    audience: "ALL", classId: null, sectionId: null, onWebsite: formData.get("onWebsite") === "on",
  }, user.id);
  if (!n.ok) return { error: "notice", at: Date.now() };
  const a = await setAttachment(sdb, school.id, n.id, pdf, user.id);
  if (!a.ok) return { error: a.error, at: Date.now() };
  await setPublished(sdb, school.id, n.id, true, user.id);
  revalidatePath("/admin/notices");
  revalidatePath("/portal/notices");
  revalidatePath("/");
  return { noticeId: n.id, at: Date.now() };
}
