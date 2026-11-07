"use server";

// The application fee and the office's decision (T6.10).
//   manualPayAction   the parent's TrxID, from their copy (no login: an open action, listed in
//                     auth/write-guard.test.ts; the service checks the rest)
//   the others        the office (admission.manage; the settings: settings.manage)
// After a decision the parent gets one SMS (accepted / rejected); an SMS problem never undoes it.
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSchoolDb, requireSchool } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { admissionSms, tryAutoSms } from "@/server/sms/auto";
import { admissionOnline } from "./applications";
import { parseManualPayment, parsePaySettings } from "./pay-schema";
import {
  acceptApplication, offeredWallets, paySettings, recordCash, rejectApplication, rejectPayment, reopenApplication, savePaySettings, submitManualPayment, verifyPayment, type Decided,
} from "./payments";

export type PayState = { errors?: Record<string, string>; error?: string; values?: Record<string, string>; done?: boolean; at?: number };

// ── The parent ─────────────────────────────────────────────────────────

/** Bound with the application's token. */
export async function manualPayAction(token: string, _prev: PayState, formData: FormData): Promise<PayState> {
  const school = await requireSchool();
  const sdb = forSchool(school.id);
  const values = { method: String(formData.get("method") ?? ""), trxId: String(formData.get("trxId") ?? ""), senderPhone: String(formData.get("senderPhone") ?? "") };
  if (!(await admissionOnline(school.id, new Date()))) return { error: "off", values, at: Date.now() };
  const p = parseManualPayment(formData, offeredWallets(await paySettings(sdb)).map((w) => w.method));
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await submitManualPayment(sdb, school.id, token, p.data);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(`/admission/a/${token}`);
  return { done: true, at: Date.now() };
}

// ── The office ─────────────────────────────────────────────────────────

export async function savePaySettingsAction(_prev: PayState, formData: FormData): Promise<PayState> {
  const user = await assertPermission("settings.manage");
  const { school, sdb } = await getSchoolDb();
  const keep = ["bkashNumber", "bkashKind", "nagadNumber", "nagadKind", "rocketNumber", "rocketKind", "instructions", "sslStoreId"];
  const values = { ...Object.fromEntries(keep.map((k) => [k, String(formData.get(k) ?? "")])), sslEnabled: formData.get("sslEnabled") === "on" ? "on" : "", sslSandbox: formData.get("sslSandbox") === "on" ? "on" : "" };
  const before = await paySettings(sdb);
  const p = parsePaySettings(formData, !!before?.hasPass);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  await savePaySettings(sdb, school.id, p.data, user.id);
  revalidatePath("/admin/admission/payment");
  return { done: true, at: Date.now() };
}

const reasonOf = (f: FormData) => String(f.get("reason") ?? "").replace(/\s+/g, " ").trim().slice(0, 300);

async function office() {
  const user = await assertPermission("admission.manage");
  const { school, sdb } = await getSchoolDb();
  return { user, school, sdb };
}

/** One SMS to the parent about a decision (needs the SMS module and credits). */
async function tell(sdb: SchoolDb, schoolId: number, d: Decided, kind: "accepted" | "rejected", reason: string | null = null) {
  const s = await db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { id: true, nameBn: true, nameEn: true, phone: true } });
  return tryAutoSms(() => admissionSms(sdb, s, { to: d.phone, appNo: d.appNo, kind, reason, refKey: `adm-${kind}-${d.applicationId}-${d.decidedAt.getTime()}` }));
}

const refresh = (): PayState => {
  revalidatePath("/admin/admission", "layout");
  return { done: true, at: Date.now() };
};

export async function verifyPaymentAction(paymentId: number): Promise<PayState> {
  const { user, school, sdb } = await office();
  const r = await verifyPayment(sdb, school.id, paymentId, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  if (r.decided) await tell(sdb, school.id, r.decided, "accepted");
  return refresh();
}

export async function rejectPaymentAction(paymentId: number, _prev: PayState, formData: FormData): Promise<PayState> {
  const { user, school, sdb } = await office();
  const reason = reasonOf(formData);
  if (reason.length < 3) return { errors: { reason: "reason" }, at: Date.now() };
  const r = await rejectPayment(sdb, school.id, paymentId, reason, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  return refresh();
}

export async function cashAction(applicationId: number, _prev: PayState, formData: FormData): Promise<PayState> {
  const { user, school, sdb } = await office();
  const r = await recordCash(sdb, school.id, applicationId, reasonOf(formData) || null, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  if (r.decided) await tell(sdb, school.id, r.decided, "accepted");
  return refresh();
}

export async function acceptAction(applicationId: number): Promise<PayState> {
  const { user, school, sdb } = await office();
  const r = await acceptApplication(sdb, school.id, applicationId, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  if (r.decided) await tell(sdb, school.id, r.decided, "accepted");
  return refresh();
}

export async function rejectApplicationAction(applicationId: number, _prev: PayState, formData: FormData): Promise<PayState> {
  const { user, school, sdb } = await office();
  const reason = reasonOf(formData);
  if (reason.length < 3) return { errors: { reason: "reason" }, at: Date.now() };
  const r = await rejectApplication(sdb, school.id, applicationId, reason, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  if (r.decided && formData.get("sms") === "on") await tell(sdb, school.id, r.decided, "rejected", reason);
  return refresh();
}

export async function reopenAction(applicationId: number): Promise<PayState> {
  const { user, school, sdb } = await office();
  const r = await reopenApplication(sdb, school.id, applicationId, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  return refresh();
}
