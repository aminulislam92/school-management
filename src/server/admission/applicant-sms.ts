// SMS to a circular's applicants by where they stand (T10.6). Always `sdb`. The same two steps
// and rules as the school's bulk SMS (src/server/sms/bulk.ts): a preview with the people, parts,
// credits and sample texts, then the send with that preview's token and credits (anything
// changed → shown again, nothing sent); credits all-or-nothing; never twice (refKey
// "adm-bulk:<token>:<application>"); every send in the AuditLog, listed on the page.
import "server-only";
import { toDhakaYmd, ymdOf } from "@/lib/dates";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { smsAmount, smsDate, smsDateTime, smsInt, smsLocale, type SmsLocale } from "@/server/sms/auto-text";
import { fresh, type BulkPreview, type BulkSend, type SmsSchool } from "@/server/sms/bulk";
import { fillTemplate } from "@/server/sms/parts";
import { enqueueSms, planSms, type SmsItem } from "@/server/sms/queue";
import { toPaisa } from "@/server/services/fees";
import { APPLICANT_GROUPS, type ApplicantGroup, type ApplicantSmsInput } from "./applicant-sms-schema";

const nameIn = (x: { nameBn: string | null; nameEn: string }, l: SmsLocale) => (l === "bn" && x.nameBn ? x.nameBn : x.nameEn);

type Row = {
  id: number; appNo: string; phone: string; status: string; nameBn: string; nameEn: string; examRoll: number | null; meritPos: number | null;
  admitBy: Date | null; studentId: number | null; seatId: number;
  seat: { fee: { toFixed(n: number): string }; examAt: Date | null; examPlace: string | null; class: { nameBn: string; nameEn: string } };
  payments: { status: string }[];
};

/** Who is in the group (in order), from the circular's applications. */
export function inGroup(rows: readonly Row[], group: ApplicantGroup): Row[] {
  switch (group) {
    case "FEE_DUE": return rows.filter((r) => r.status === "SUBMITTED" && toPaisa(amountText(r.seat.fee)) > 0 && !r.payments.some((p) => p.status === "VERIFIED"));
    case "ACCEPTED": return rows.filter((r) => r.status === "PAID");
    case "EXAM": return rows.filter((r) => r.examRoll !== null && r.seat.examAt && ["PAID", "SELECTED", "WAITING", "NOT_SELECTED"].includes(r.status));
    case "SELECTED": return rows.filter((r) => r.status === "SELECTED" && r.studentId === null);
    case "WAITING": return rows.filter((r) => r.status === "WAITING");
    case "NOT_SELECTED": return rows.filter((r) => r.status === "NOT_SELECTED");
    case "ADMITTED": return rows.filter((r) => r.status === "ADMITTED");
    case "ALL": return rows.filter((r) => r.status !== "REJECTED");
  }
}

const loadRows = (sdb: SchoolDb, circularId: number, seatId: number | null): Promise<Row[]> =>
  sdb.admissionApplication.findMany({
    where: { circularId, ...(seatId ? { seatId } : {}) },
    orderBy: [{ seat: { class: { order: "asc" } } }, { meritPos: { sort: "asc", nulls: "last" } }, { appNo: "asc" }],
    select: {
      id: true, appNo: true, phone: true, status: true, nameBn: true, nameEn: true, examRoll: true, meritPos: true, admitBy: true, studentId: true, seatId: true,
      seat: { select: { fee: true, examAt: true, examPlace: true, class: { select: { nameBn: true, nameEn: true } } } },
      payments: { where: { purpose: "APPLICATION" }, select: { status: true } },
    },
  });

/** How many are in each group now (all classes), for the form. */
export async function applicantGroupCounts(sdb: SchoolDb, circularId: number): Promise<Record<ApplicantGroup, number>> {
  const rows = await loadRows(sdb, circularId, null);
  return Object.fromEntries(APPLICANT_GROUPS.map((g) => [g, inGroup(rows, g).length])) as Record<ApplicantGroup, number>;
}

async function recipients(sdb: SchoolDb, school: SmsSchool, circularId: number, input: ApplicantSmsInput, token: string, now: Date) {
  const setting = await sdb.schoolSetting.findFirst({ select: { defaultLocale: true } });
  const l = smsLocale(setting?.defaultLocale);
  const rows = await loadRows(sdb, circularId, input.seatId);
  const who = inGroup(rows, input.group);
  const common = { school_name: nameIn(school, l), date: smsDate(toDhakaYmd(now), l) };
  // a waiting child's place among those still waiting in their class (rows are in merit order)
  const waitingPlace = new Map<number, number>();
  const perSeat = new Map<number, number>();
  for (const r of rows) {
    if (r.status !== "WAITING") continue;
    const n = (perSeat.get(r.seatId) ?? 0) + 1;
    perSeat.set(r.seatId, n);
    waitingPlace.set(r.id, n);
  }
  const items: SmsItem[] = who.map((r) => ({
    to: r.phone,
    refKey: `adm-bulk:${token}:${r.id}`,
    body: fillTemplate(input.body, {
      ...common,
      name: nameIn(r, l), app_no: r.appNo, class: nameIn(r.seat.class, l),
      amount: smsAmount(amountText(r.seat.fee), l),
      exam_date: r.seat.examAt ? smsDateTime(r.seat.examAt, l) : "", exam_place: r.seat.examPlace ?? "", roll: r.examRoll === null ? "" : smsInt(r.examRoll, l),
      last_day: r.admitBy ? smsDate(ymdOf(r.admitBy), l) : "",
      place: smsInt(waitingPlace.get(r.id) ?? null, l),
    }).text,
  }));
  return { items, people: who.length };
}

export async function previewApplicantSms(sdb: SchoolDb, school: SmsSchool, circularId: number, input: ApplicantSmsInput, token: string, now = new Date()): Promise<BulkPreview> {
  const r = await recipients(sdb, school, circularId, input, token, now);
  const f = await fresh(sdb, r.items);
  const plan = await planSms(sdb, f.items, "ADMISSION");
  return {
    token, people: r.people, noPhone: 0, already: f.already, messages: plan.messages.length,
    duplicates: plan.skipped.filter((s) => s.reason === "duplicate").length,
    badPhone: plan.skipped.filter((s) => s.reason === "phone").length,
    parts: plan.parts, credits: plan.credits, balance: plan.balance, samples: plan.messages.slice(0, 3).map((m) => m.body),
  };
}

export async function sendApplicantSms(sdb: SchoolDb, school: SmsSchool, circularId: number, input: ApplicantSmsInput, token: string, expectCredits: number, actorId: number, now = new Date()): Promise<BulkSend> {
  const r = await recipients(sdb, school, circularId, input, token, now);
  const f = await fresh(sdb, r.items);
  const plan = await planSms(sdb, f.items, "ADMISSION");
  if (plan.credits !== expectCredits) return { ok: false, error: "changed", preview: await previewApplicantSms(sdb, school, circularId, input, token, now) };
  const q = await enqueueSms(sdb, school.id, f.items, "ADMISSION");
  if (!q.ok) return q.error === "credits" ? { ok: false, error: "credits", needed: q.needed, balance: q.balance } : { ok: false, error: q.error };
  const seat = input.seatId ? await sdb.admissionSeat.findUnique({ where: { id: input.seatId }, select: { class: { select: { nameEn: true } } } }) : null;
  await audit(sdb, {
    schoolId: school.id, userId: actorId, action: "BULK_SMS", entity: "AdmissionCircular", entityId: circularId,
    after: { group: input.group, class: seat?.class.nameEn ?? "all", messages: q.queued, credits: q.credits, text: input.body.slice(0, 200) },
  });
  const s = await sdb.schoolSetting.findFirst({ select: { smsCreditBalance: true } });
  return { ok: true, queued: q.queued, credits: q.credits, balance: s?.smsCreditBalance ?? 0 };
}

/** The circular's sends so far, newest first (from the AuditLog). */
export async function applicantSmsHistory(sdb: SchoolDb, circularId: number) {
  const rows = await sdb.auditLog.findMany({
    where: { entity: "AdmissionCircular", entityId: String(circularId), action: "BULK_SMS" },
    orderBy: { createdAt: "desc" }, take: 20,
    select: { id: true, createdAt: true, after: true, user: { select: { staff: { select: { nameBn: true, nameEn: true } }, email: true } } },
  });
  return rows.map((r) => {
    const a = (r.after ?? {}) as Record<string, unknown>;
    return { id: r.id, at: r.createdAt, group: String(a.group ?? ""), cls: String(a.class ?? ""), messages: Number(a.messages ?? 0), credits: Number(a.credits ?? 0), text: String(a.text ?? ""), by: r.user?.staff ?? null };
  });
}
