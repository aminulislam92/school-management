// Automatic SMS to guardians (T5.8, US-5.2 / 6.6 / 7.5). Called by the actions right after
// the change was saved — a problem here never undoes the change itself (the caller catches).
// Always with `sdb`. Each one:
//   - only when the school switched it on (SchoolSetting.smsOnAbsent / smsOnPayment / smsOnResult)
//   - the school's own template (SmsTemplate, /admin/sms/templates later) in its default
//     language; the built-in default when the school has none
//   - to the student's primary guardian (the first guardian when none is marked primary)
//   - a `refKey` says what it is about: the same thing never goes twice, and it can be taken
//     back while still in the queue
//   - credits as always (queue.ts): not enough → nothing is queued, the caller shows why
//
//   absence   only for today, only students who just became ABSENT; waits ABSENT_DELAY_MINUTES
//             (a wrong mark corrected in time takes it back, credits returned). Absent the
//             school's limit of days in a row (T5.8a): one "please contact us" notice that day,
//             no daily SMS after it
//   receipt   at once, with the amount and receipt number
//   result    each student's GPA and merit position; a scheduled result's SMS waits for the
//             publish time (moved with it, taken back if it is unpublished)
import "server-only";
import { createHash } from "node:crypto";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import type { Prisma, SmsPurpose } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { DEFAULT_SMS_TEMPLATES } from "@/server/school-defaults";
import { type AutoSms, ABSENT_DELAY_MINUTES, absentKey, absentStreakKey, absentStreakPrefix, finalResultName, receiptKey, resultKey, resultPrefix, smsAmount, smsClass, smsDate, smsDateTime, smsGpa, smsInt, smsLocale, type SmsLocale } from "./auto-text";
import { absenceStreaks, streakLimit } from "@/server/attendance/streaks";
import { streakSms } from "@/server/services/absence-streak";
import { kickSms } from "./kick";
import { cancelSms, enqueueSms, type SmsItem } from "./queue";
import { fillTemplate } from "./parts";

export type SmsSchool = { id: number; nameBn: string; nameEn: string };
export type { AutoSms };

/** An SMS problem must never undo or hide the saved change: log it, tell the page "error". */
export async function tryAutoSms(work: () => Promise<AutoSms>): Promise<AutoSms> {
  try {
    return await work();
  } catch (e) {
    console.error("[sms] automatic SMS failed", e);
    return { status: "error" };
  }
}

type Toggle = "smsOnAbsent" | "smsOnPayment" | "smsOnResult";

type TemplateKey = "ABSENT" | "ABSENT_STREAK" | "RECEIPT" | "RESULT";
async function templateBody(sdb: SchoolDb, key: TemplateKey, locale: SmsLocale) {
  const t = (await sdb.smsTemplate.findFirst({ where: { key }, select: { bodyBn: true, bodyEn: true } })) ?? DEFAULT_SMS_TEMPLATES.find((d) => d.key === key)!;
  return locale === "bn" ? t.bodyBn : t.bodyEn;
}

async function prepare(sdb: SchoolDb, toggle: Toggle, key: TemplateKey) {
  const setting = await sdb.schoolSetting.findFirst({ select: { defaultLocale: true, smsOnAbsent: true, smsOnPayment: true, smsOnResult: true } });
  if (!setting?.[toggle]) return null;
  const locale = smsLocale(setting.defaultLocale);
  return { locale, body: await templateBody(sdb, key, locale) };
}

const studentSelect = {
  nameBn: true, nameEn: true, status: true,
  guardians: { select: { isPrimary: true, guardian: { select: { phone: true } } }, orderBy: [{ isPrimary: "desc" }, { id: "asc" }] },
} satisfies Prisma.StudentSelect;
type StudentForSms = { nameBn: string; nameEn: string; status: string; guardians: { isPrimary: boolean; guardian: { phone: string } }[] };
const guardianPhone = (s: StudentForSms) => s.guardians[0]?.guardian.phone ?? null;
const nameIn = (x: { nameBn: string; nameEn: string }, l: SmsLocale) => (l === "bn" ? x.nameBn : x.nameEn);

async function send(sdb: SchoolDb, schoolId: number, purpose: SmsPurpose, items: SmsItem[], noPhone: number, sendAfter: Date | null): Promise<AutoSms> {
  if (items.length === 0) return { status: "nothing" };
  if (!(await schoolFeaturesAt(schoolId, new Date())).has("sms")) return { status: "nothing" }; // not in the school's plan (T6.6)
  // the same thing already queued or sent (a second save, a second click) → not again
  const had = await sdb.smsMessage.findMany({ where: { refKey: { in: items.map((i) => i.refKey!) }, status: { not: "CANCELLED" } }, select: { refKey: true } });
  const seen = new Set(had.map((h) => h.refKey));
  const fresh = items.filter((i) => !seen.has(i.refKey!));
  if (fresh.length === 0) return { status: "nothing" };
  const r = await enqueueSms(sdb, schoolId, fresh, purpose, { sendAfter: sendAfter ?? undefined });
  if (r.ok && !sendAfter) {
    // now, not at the next minute's cron run (a receipt, an absence: the guardian expects it at once)
    const ids = await sdb.smsMessage.findMany({ where: { refKey: { in: fresh.map((i) => i.refKey!) }, status: "QUEUED" }, select: { id: true } });
    kickSms(ids.map((m) => m.id));
  }
  if (r.ok) return { status: "queued", queued: r.queued, noPhone: noPhone + r.skipped.filter((s) => s.reason === "phone").length, sendAfter };
  if (r.error === "credits") return { status: "credits", needed: r.needed, balance: r.balance };
  return { status: "nothing" };
}

/**
 * After attendance was saved for `date` (= today): SMS for those who just became absent;
 * those who are no longer absent get theirs taken back if it hasn't gone yet.
 */
export async function absenceSms(sdb: SchoolDb, school: SmsSchool, input: { date: string; nowAbsent: number[]; noLongerAbsent: number[] }, now = new Date()): Promise<AutoSms> {
  if (input.noLongerAbsent.length) {
    await cancelSms(sdb, school.id, { refKeys: input.noLongerAbsent.map((id) => absentKey(id, input.date)) }, "marked present again");
    for (const id of input.noLongerAbsent) await cancelSms(sdb, school.id, { prefix: absentStreakPrefix(id) }, "marked present again");
  }
  if (input.nowAbsent.length === 0) return { status: "nothing" };
  const p = await prepare(sdb, "smsOnAbsent", "ABSENT");
  if (!p) return { status: "off" };
  const rows = await sdb.enrollment.findMany({
    where: { id: { in: input.nowAbsent } },
    select: { id: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, student: { select: studentSelect } },
  });
  // absent many days in a row (T5.8a): one notice on the day the limit is reached, then none
  const limit = await streakLimit(sdb);
  const streaks = await absenceStreaks(sdb, input.nowAbsent, input.date, limit);
  let noticeBody: string | null = null;
  let noPhone = 0;
  let stopped = 0;
  const items: SmsItem[] = [];
  for (const e of rows) {
    const to = guardianPhone(e.student);
    if (!to || e.student.status !== "ACTIVE") {
      noPhone += to ? 0 : 1;
      continue;
    }
    const streak = streaks.get(e.id) ?? { days: 1, since: input.date };
    const kind = streakSms(streak.days, limit);
    if (kind === "none") {
      stopped++;
      continue;
    }
    const vars = { date: smsDate(input.date, p.locale), student_name: nameIn(e.student, p.locale), class: smsClass(nameIn(e.class, p.locale), e.section.name), school_name: nameIn(school, p.locale), days: smsInt(streak.days, p.locale) };
    if (kind === "notice") {
      noticeBody ??= await templateBody(sdb, "ABSENT_STREAK", p.locale);
      items.push({ to, body: fillTemplate(noticeBody, vars).text, refKey: absentStreakKey(e.id, streak.since) });
    } else items.push({ to, body: fillTemplate(p.body, vars).text, refKey: absentKey(e.id, input.date) });
  }
  const r = await send(sdb, school.id, "ABSENT", items, noPhone, new Date(now.getTime() + ABSENT_DELAY_MINUTES * 60_000));
  if (!stopped) return r;
  if (r.status === "queued") return { ...r, stopped };
  return r.status === "nothing" ? { status: "queued", queued: 0, noPhone, sendAfter: null, stopped } : r;
}

/** After a payment: the receipt by SMS — to the guardian who paid online, else to the primary guardian. */
export async function receiptSms(sdb: SchoolDb, school: SmsSchool, paymentId: number): Promise<AutoSms> {
  const r = await receiptSmsWork(sdb, school, paymentId);
  if (process.env.NODE_ENV !== "production") {
    const why =
      r.status === "off" ? "off — School settings → General: \"when fees are paid\" is not ticked" :
      r.status === "queued" && r.queued === 0 ? "no guardian mobile number on the student" :
      r.status === "nothing" ? "nothing sent (SMS isn't in the school's plan, or this receipt's SMS went already)" :
      r.status === "credits" ? `no SMS credits (needs ${r.needed}, has ${r.balance})` : r.status;
    const to = r.status === "queued" ? (await sdb.smsMessage.findFirst({ where: { refKey: receiptKey(paymentId) }, orderBy: { id: "desc" }, select: { to: true } }))?.to : null;
    console.log(`[DEV] Receipt SMS for payment #${paymentId}: ${why}${to ? ` → ${to}` : ""}`);
  }
  return r;
}

async function receiptSmsWork(sdb: SchoolDb, school: SmsSchool, paymentId: number): Promise<AutoSms> {
  const p = await prepare(sdb, "smsOnPayment", "RECEIPT");
  if (!p) return { status: "off" };
  const pay = await sdb.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true, receiptNo: true, amount: true, status: true, paidAt: true,
      enrollment: { select: { class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, student: { select: studentSelect } } },
      online: { select: { userId: true } }, // paid by a guardian from the portal
    },
  });
  if (!pay || pay.status !== "VALID") return { status: "nothing" };
  // paid online: to the guardian who paid (their login's number); at the office: the primary guardian
  const payer = pay.online ? await sdb.user.findUnique({ where: { id: pay.online.userId }, select: { phone: true } }) : null;
  const to = payer?.phone || guardianPhone(pay.enrollment.student);
  if (!to) return { status: "queued", queued: 0, noPhone: 1, sendAfter: null };
  const e = pay.enrollment;
  const vars = {
    student_name: nameIn(e.student, p.locale), class: smsClass(nameIn(e.class, p.locale), e.section.name), amount: smsAmount(pay.amount.toString(), p.locale),
    receipt_no: pay.receiptNo, date: smsDate(pay.paidAt.toISOString().slice(0, 10), p.locale), school_name: nameIn(school, p.locale),
  };
  return send(sdb, school.id, "RECEIPT", [{ to, body: fillTemplate(p.body, vars).text, refKey: receiptKey(pay.id) }], 0, null);
}

/** After a result was published (now or at a set time): each student's GPA and position. */
export async function resultSms(sdb: SchoolDb, school: SmsSchool, batchId: number, now = new Date()): Promise<AutoSms> {
  const p = await prepare(sdb, "smsOnResult", "RESULT");
  if (!p) return { status: "off" };
  const b = await sdb.resultBatch.findUnique({ where: { id: batchId }, select: { id: true, status: true, kind: true, publishedAt: true, exam: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true } } } });
  if (!b || b.status !== "PUBLISHED" || !b.publishedAt) return { status: "nothing" };
  const results = await sdb.result.findMany({
    where: { batchId },
    select: { gpa: true, letterGrade: true, meritPosition: true, enrollmentId: true, enrollment: { select: { section: { select: { name: true } }, student: { select: studentSelect } } } },
  });
  const examName = b.kind === "FINAL" || !b.exam ? finalResultName(p.locale) : b.exam.name;
  let noPhone = 0;
  const items: SmsItem[] = [];
  for (const r of results) {
    const s = r.enrollment.student;
    if (s.status !== "ACTIVE") continue; // left the school since
    const to = guardianPhone(s);
    if (!to) {
      noPhone++;
      continue;
    }
    const gpa = r.gpa.toString();
    const vars = {
      exam_name: examName, student_name: nameIn(s, p.locale), class: smsClass(nameIn(b.class, p.locale), r.enrollment.section.name),
      gpa: smsGpa(gpa, r.letterGrade, p.locale), position: smsInt(r.meritPosition, p.locale), school_name: nameIn(school, p.locale),
    };
    items.push({ to, body: fillTemplate(p.body, vars).text, refKey: resultKey(batchId, r.enrollmentId, gpa, r.meritPosition) });
  }
  return send(sdb, school.id, "RESULT", items, noPhone, b.publishedAt > now ? b.publishedAt : null);
}

/** A scheduled result moved to another time: its waiting SMS move with it. */
export async function moveResultSms(sdb: SchoolDb, batchId: number, at: Date): Promise<number> {
  return (await sdb.smsMessage.updateMany({ where: { refKey: { startsWith: resultPrefix(batchId) }, status: "QUEUED" }, data: { sendAfter: at } })).count;
}

/** A result unpublished: SMS not gone yet are taken back (credits returned). */
export const cancelResultSms = (sdb: SchoolDb, schoolId: number, batchId: number) => cancelSms(sdb, schoolId, { prefix: resultPrefix(batchId) }, "result unpublished");

/** For the result page: what happened to this result's SMS so far. */
export async function resultSmsSummary(sdb: SchoolDb, batchId: number) {
  const [rows, setting] = await Promise.all([
    sdb.smsMessage.groupBy({ by: ["status"], where: { refKey: { startsWith: resultPrefix(batchId) }, status: { not: "CANCELLED" } }, _count: { _all: true } }),
    sdb.schoolSetting.findFirst({ select: { smsOnResult: true } }),
  ]);
  const n = (...st: string[]) => rows.filter((r) => st.includes(r.status)).reduce((t, r) => t + r._count._all, 0);
  return { on: !!setting?.smsOnResult, queued: n("QUEUED", "SENDING"), sent: n("SENT"), delivered: n("DELIVERED"), failed: n("FAILED"), total: n("QUEUED", "SENDING", "SENT", "DELIVERED", "FAILED") };
}

/**
 * Online admission (T6.10): tell the parent their application was accepted (fee received) or
 * rejected (with the reason). Once per decision; needs the SMS module and credits like the rest.
 */
export async function admissionSms(sdb: SchoolDb, school: SmsSchool & { phone: string | null }, input: { to: string; appNo: string; kind: "accepted" | "rejected"; reason?: string | null; refKey: string }): Promise<AutoSms> {
  const setting = await sdb.schoolSetting.findFirst({ select: { defaultLocale: true } });
  const locale = smsLocale(setting?.defaultLocale ?? "bn");
  const name = nameIn(school, locale);
  const contact = school.phone ? (locale === "bn" ? ` যোগাযোগ: ${school.phone}` : ` Contact: ${school.phone}`) : "";
  const body =
    input.kind === "accepted"
      ? locale === "bn"
        ? `${name}: ভর্তি আবেদন ${input.appNo} গৃহীত হয়েছে, আবেদন ফি পাওয়া গেছে।`
        : `${name}: admission application ${input.appNo} is accepted; the fee was received.`
      : locale === "bn"
        ? `${name}: ভর্তি আবেদন ${input.appNo} গ্রহণ করা হয়নি।${input.reason ? ` কারণ: ${input.reason.slice(0, 80)}।` : ""}${contact}`
        : `${name}: admission application ${input.appNo} was not accepted.${input.reason ? ` Reason: ${input.reason.slice(0, 80)}.` : ""}${contact}`;
  return send(sdb, school.id, "ADMISSION", [{ to: input.to, body, refKey: input.refKey }], 0, null);
}

/**
 * Online admission results (T6.11): one SMS per child when a class's result is published, and
 * one when a child on the waiting list is called. Short, the details are on the parent's copy.
 */
export async function admissionResultSms(
  sdb: SchoolDb,
  school: SmsSchool & { phone: string | null },
  className: { nameBn: string; nameEn: string },
  items: { to: string; appNo: string; kind: "SELECTED" | "WAITING" | "NOT_SELECTED" | "CALLED"; place: number | null; refKey: string }[],
): Promise<AutoSms> {
  const setting = await sdb.schoolSetting.findFirst({ select: { defaultLocale: true } });
  const locale = smsLocale(setting?.defaultLocale ?? "bn");
  const name = nameIn(school, locale);
  const cls = nameIn(className, locale);
  const contact = school.phone ? (locale === "bn" ? ` যোগাযোগ: ${school.phone}` : ` Contact: ${school.phone}`) : "";
  const body = (i: (typeof items)[number]) => {
    if (locale === "bn") {
      if (i.kind === "SELECTED") return `${name}: অভিনন্দন! ভর্তি আবেদন ${i.appNo} ${cls}-এ নির্বাচিত হয়েছে। ভর্তির নিয়ম আবেদনের কপিতে দেখুন।${contact}`;
      if (i.kind === "CALLED") return `${name}: অপেক্ষমাণ তালিকা থেকে ভর্তি আবেদন ${i.appNo} ${cls}-এ নির্বাচিত হয়েছে। দ্রুত ভর্তি হোন।${contact}`;
      if (i.kind === "WAITING") return `${name}: ভর্তি আবেদন ${i.appNo} ${cls}-এর অপেক্ষমাণ তালিকায় ${smsInt(i.place ?? 0, locale)} নম্বরে আছে। আসন খালি হলে জানানো হবে।`;
      return `${name}: ভর্তি আবেদন ${i.appNo} ${cls}-এ এবার নির্বাচিত হয়নি।`;
    }
    if (i.kind === "SELECTED") return `${name}: Congratulations! Application ${i.appNo} is selected for ${cls}. See your copy for how to get admitted.${contact}`;
    if (i.kind === "CALLED") return `${name}: from the waiting list, application ${i.appNo} is now selected for ${cls}. Please get admitted soon.${contact}`;
    if (i.kind === "WAITING") return `${name}: application ${i.appNo} is number ${i.place ?? 0} on the waiting list for ${cls}. We will tell you if a seat frees up.`;
    return `${name}: application ${i.appNo} was not selected for ${cls} this time.`;
  };
  return send(sdb, school.id, "ADMISSION", items.map((i) => ({ to: i.to, body: body(i), refKey: i.refKey })), 0, null);
}

/**
 * The admission test (after T6.11): each child with a roll gets when, where and their roll, and
 * where the admit card is (their copy). The refKey holds the time and place, so "send again"
 * after a change of date tells everyone the new one, and otherwise only fills the gaps.
 */
export async function admissionExamSms(
  sdb: SchoolDb,
  school: SmsSchool & { phone: string | null },
  className: { nameBn: string; nameEn: string },
  exam: { at: Date; place: string },
  items: { to: string; applicationId: number; roll: number }[],
): Promise<AutoSms> {
  const setting = await sdb.schoolSetting.findFirst({ select: { defaultLocale: true } });
  const locale = smsLocale(setting?.defaultLocale ?? "bn");
  const name = nameIn(school, locale);
  const cls = nameIn(className, locale);
  const when = smsDateTime(exam.at, locale);
  const stamp = `${exam.at.getTime()}:${createHash("sha1").update(exam.place).digest("hex").slice(0, 8)}`;
  const body = (roll: number) =>
    locale === "bn"
      ? `${name}: ${cls} ভর্তি পরীক্ষা ${when}, ${exam.place}। রোল ${smsInt(roll, locale)}। প্রবেশপত্র আবেদনের কপিতে।`
      : `${name}: ${cls} admission test ${when}, ${exam.place}. Roll ${roll}. Admit card: on your application copy.`;
  return send(sdb, school.id, "ADMISSION", items.map((i) => ({ to: i.to, body: body(i.roll), refKey: `adm-exam-${i.applicationId}:${stamp}` })), 0, null);
}
