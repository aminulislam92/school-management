"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { cancelResultSms, moveResultSms, resultSms, tryAutoSms, type AutoSms } from "@/server/sms/auto";
import { checkPublishTime } from "./publish-time";
import { addAdjustment, publishBatch, removeAdjustment, rescheduleBatch, saveRemark, setBatchOnWebsite, unpublishBatch } from "./review";

export type ReviewState = { error?: string; done?: boolean; sms?: AutoSms; values?: Record<string, string>; at?: number };

const refresh = (batchId: number) => {
  revalidatePath(`/admin/results/${batchId}`);
  revalidatePath("/admin/results");
  revalidatePath("/admin/results/process");
};

/** Publish one processed result (bound on the review page). Fields: when (now | later), at (Dhaka time). */
export async function publishBatchAction(batchId: number, _prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await assertPermission("result.publish");
  const { school, sdb } = await getSchoolDb();
  const values = { when: String(formData.get("when") ?? "now"), at: String(formData.get("at") ?? "") };
  let at: Date | undefined;
  if (values.when === "later") {
    const c = checkPublishTime(values.at, new Date());
    if (!c.ok) return { error: c.error, values, at: Date.now() };
    at = c.at;
  }
  const r = await publishBatch(sdb, school.id, batchId, user.id, at);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  // scheduled: the SMS wait in the queue for the publish time
  const sms = await tryAutoSms(() => resultSms(sdb, school, batchId));
  refresh(batchId);
  return { done: true, sms, at: Date.now() };
}

/** Move a scheduled publishing time. Field: at (Dhaka time). */
export async function rescheduleBatchAction(batchId: number, _prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await assertPermission("result.publish");
  const { school, sdb } = await getSchoolDb();
  const values = { at: String(formData.get("at") ?? "") };
  const c = checkPublishTime(values.at, new Date());
  if (!c.ok) return { error: c.error, values, at: Date.now() };
  const r = await rescheduleBatch(sdb, school.id, batchId, c.at, user.id);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  await tryAutoSms(async () => (await moveResultSms(sdb, batchId, c.at), { status: "nothing" }));
  refresh(batchId);
  return { done: true, at: Date.now() };
}

/** Take a published result back, or cancel its schedule. Field: reason. */
export async function unpublishBatchAction(batchId: number, _prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await assertPermission("result.publish");
  const { school, sdb } = await getSchoolDb();
  const values = { reason: String(formData.get("reason") ?? "") };
  const r = await unpublishBatch(sdb, school.id, batchId, values.reason, user.id);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  await tryAutoSms(async () => (await cancelResultSms(sdb, school.id, batchId), { status: "nothing" }));
  refresh(batchId);
  return { done: true, at: Date.now() };
}

/** Leave one exam out of a weighted subject for an absent student. Fields: enrollmentId, subjectKey, examId, reason. */
export async function addAdjustmentAction(batchId: number, _prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await assertPermission("result.process");
  const { school, sdb } = await getSchoolDb();
  const values = {
    enrollmentId: String(formData.get("enrollmentId") ?? ""), subjectKey: String(formData.get("subjectKey") ?? ""),
    examId: String(formData.get("examId") ?? ""), reason: String(formData.get("reason") ?? ""),
  };
  const r = await addAdjustment(sdb, school.id, { batchId, enrollmentId: Number(values.enrollmentId), subjectKey: Number(values.subjectKey), examId: Number(values.examId), reason: values.reason }, user.id);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  refresh(batchId);
  return { done: true, at: Date.now() };
}

export async function removeAdjustmentAction(batchId: number, adjustmentId: number): Promise<ReviewState> {
  const user = await assertPermission("result.process");
  const { school, sdb } = await getSchoolDb();
  const r = await removeAdjustment(sdb, school.id, adjustmentId, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  refresh(batchId);
  return { done: true, at: Date.now() };
}

/** Send the result SMS to those who haven't had it (after buying credits, or a guardian's number added). */
export async function sendResultSmsAction(batchId: number): Promise<ReviewState> {
  await assertPermission("result.publish");
  const { school, sdb } = await getSchoolDb();
  const sms = await tryAutoSms(() => resultSms(sdb, school, batchId));
  refresh(batchId);
  return { done: true, sms, at: Date.now() };
}

/** A teacher's remark on one student's result (admin or the section's class teacher). Field: text. */
export async function saveRemarkAction(batchId: number, enrollmentId: number, _prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await assertPermission("result.review");
  const { school, sdb } = await getSchoolDb();
  const values = { text: String(formData.get("text") ?? "") };
  const r = await saveRemark(sdb, school.id, user, { batchId, enrollmentId, text: values.text });
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(`/admin/results/${batchId}`);
  return { done: true, at: Date.now() };
}

/** On the website's result search or not (bound on the review page). Field: onWebsite (a box). */
export async function setBatchWebsiteAction(batchId: number, _prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await assertPermission("result.publish");
  const { school, sdb } = await getSchoolDb();
  const r = await setBatchOnWebsite(sdb, school.id, batchId, formData.get("onWebsite") === "on", user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  refresh(batchId);
  revalidatePath("/results");
  return { done: true, at: Date.now() };
}
