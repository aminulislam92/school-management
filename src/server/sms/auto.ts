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
//   staff     (T4.19, SchoolSetting.smsOnMarksRequest) a teacher's marks request → every active
//             admin; the admin's answer → that teacher. Between 09:00 and 21:00 only (else the
//             next morning), school credits as usual
//   leave     (T8, SchoolSetting.smsOnLeaveRequest) a staff member's own leave application →
//             every active admin; the admin's answer (approved / declined) → that staff member.
//             Same hours and credits as the marks requests
//   student   (T8.6, SchoolSetting.smsOnStudentLeave) a guardian's leave application → the
//   leave     section's class teacher (none: every admin); the answer → the guardian. Approving
//             also takes back an "absent" SMS still waiting for those days (cancelAbsenceSms)
import "server-only";
import { createHash } from "node:crypto";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import type { Prisma, SmsPurpose } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { DEFAULT_SMS_TEMPLATES } from "@/server/school-defaults";
import { type AutoSms, ABSENT_DELAY_MINUTES, absentKey, arrivedKey, departedKey, smsTime, absentStreakKey, absentStreakPrefix, finalResultName, leaveDecisionKey, leaveRequestKey, studentLeaveDecisionKey, studentLeaveRequestKey, marksDecisionKey, marksRequestKey, receiptKey, resultKey, resultPrefix, smsAmount, smsClass, smsDate, smsDateTime, smsGpa, smsInt, smsLocale, smsNote, tidySms, type SmsLocale } from "./auto-text";
import { normalizeBdPhone } from "@/lib/bangla";
import { daytime } from "./admin-notice";
import { absenceStreaks, streakLimit } from "@/server/attendance/streaks";
import { streakSms } from "@/server/services/absence-streak";
import { kickSms } from "./kick";
import { cancelSms, enqueueSms, type SmsItem } from "./queue";
import { fillTemplate } from "./parts";
import { cancelResultNotifications, moveResultNotifications, notifyAbsence, notifyReceipt, notifyResult, notifyStudentLeaveDecided } from "@/server/notifications/portal-events";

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

type Toggle = "smsOnAbsent" | "smsOnPayment" | "smsOnResult" | "smsOnMarksRequest" | "smsOnLeaveRequest" | "smsOnStudentLeave" | "smsOnProfileChange";

type TemplateKey = "ARRIVED" | "DEPARTED" | "ABSENT" | "ABSENT_STREAK" | "RECEIPT" | "RESULT" | "MARKS_REQUEST" | "MARKS_APPROVED" | "MARKS_DECLINED" | "LEAVE_REQUEST" | "LEAVE_APPROVED" | "LEAVE_DECLINED" | "STUDENT_LEAVE_REQUEST" | "STUDENT_LEAVE_APPROVED" | "STUDENT_LEAVE_DECLINED" | "PROFILE_REQUEST" | "PROFILE_APPROVED" | "PROFILE_DECLINED" | "BANK_CHANGED";
async function templateBody(sdb: SchoolDb, key: TemplateKey, locale: SmsLocale) {
  const t = (await sdb.smsTemplate.findFirst({ where: { key }, select: { bodyBn: true, bodyEn: true } })) ?? DEFAULT_SMS_TEMPLATES.find((d) => d.key === key)!;
  return locale === "bn" ? t.bodyBn : t.bodyEn;
}

async function prepare(sdb: SchoolDb, toggle: Toggle, key: TemplateKey) {
  const setting = await sdb.schoolSetting.findFirst({ select: { defaultLocale: true, smsOnAbsent: true, smsOnPayment: true, smsOnResult: true, smsOnMarksRequest: true, smsOnLeaveRequest: true, smsOnStudentLeave: true, smsOnProfileChange: true } });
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
  await notifyAbsence(sdb, school.id, input); // T14.4: the families' bell, whatever the SMS settings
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
  await notifyReceipt(sdb, school.id, paymentId); // T14.4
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
  await notifyResult(sdb, school.id, batchId); // T14.4: shown from the publish time
  const p = await prepare(sdb, "smsOnResult", "RESULT");
  if (!p) return { status: "off" };
  const b = await sdb.resultBatch.findUnique({ where: { id: batchId }, select: { id: true, status: true, kind: true, publishedAt: true, onWebsite: true, exam: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true } } } });
  if (!b || b.status !== "PUBLISHED" || !b.publishedAt) return { status: "nothing" };
  const link = b.onWebsite ? await resultLink(sdb) : "";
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
      result_link: link,
    };
    items.push({ to, body: fillTemplate(p.body, vars).text, refKey: resultKey(batchId, r.enrollmentId, gpa, r.meritPosition) });
  }
  return send(sdb, school.id, "RESULT", items, noPhone, b.publishedAt > now ? b.publishedAt : null);
}

/**
 * The website's result search for the SMS's {result_link}: "abc.edu.example.com/results" (no
 * "https://", fewer characters), or "" while the school's search is off.
 */
async function resultLink(sdb: SchoolDb): Promise<string> {
  const [site, s] = await Promise.all([
    sdb.schoolWebsite.findFirst({ select: { showResults: true } }),
    sdb.school.findFirst({ select: { code: true, customDomain: true } }),
  ]);
  if (!site?.showResults || !s) return "";
  const root = (process.env.ROOT_DOMAIN ?? "localhost").replace(/:\d+$/, "");
  return `${s.customDomain || `${s.code}.${root}`}/results`;
}

/** A scheduled result moved to another time: its waiting SMS move with it. */
export async function moveResultSms(sdb: SchoolDb, batchId: number, at: Date): Promise<number> {
  await moveResultNotifications(sdb, batchId, at); // T14.4
  return (await sdb.smsMessage.updateMany({ where: { refKey: { startsWith: resultPrefix(batchId) }, status: "QUEUED" }, data: { sendAfter: at } })).count;
}

/** A result unpublished: SMS not gone yet are taken back (credits returned). */
export const cancelResultSms = async (sdb: SchoolDb, schoolId: number, batchId: number) => {
  await cancelResultNotifications(sdb, batchId); // T14.4
  return cancelSms(sdb, schoolId, { prefix: resultPrefix(batchId) }, "result unpublished");
};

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
  // T10.2: admitBy — the chosen child's last day to get admitted; REMIND / LAST_DAY: the reminders
  items: { to: string; appNo: string; kind: "SELECTED" | "WAITING" | "NOT_SELECTED" | "CALLED" | "REMIND" | "LAST_DAY"; place: number | null; refKey: string; admitBy?: string | null }[],
): Promise<AutoSms> {
  const setting = await sdb.schoolSetting.findFirst({ select: { defaultLocale: true } });
  const locale = smsLocale(setting?.defaultLocale ?? "bn");
  const name = nameIn(school, locale);
  const cls = nameIn(className, locale);
  const contact = school.phone ? (locale === "bn" ? ` যোগাযোগ: ${school.phone}` : ` Contact: ${school.phone}`) : "";
  const by = (i: (typeof items)[number]) => (i.admitBy ? smsDate(i.admitBy, locale) : null);
  const body = (i: (typeof items)[number]) => {
    const d = by(i);
    if (locale === "bn") {
      if (i.kind === "REMIND") return `${name}: ভর্তি আবেদন ${i.appNo} (${cls}) — ভর্তির শেষ তারিখ ${d}। এর মধ্যে ভর্তি না হলে আসন অপেক্ষমাণ তালিকার পরের জনকে দেওয়া হবে।${contact}`;
      if (i.kind === "LAST_DAY") return `${name}: ভর্তি আবেদন ${i.appNo} (${cls}) — আজ ভর্তির শেষ দিন। আজ ভর্তি না হলে আসন বাতিল হবে।${contact}`;
      if (i.kind === "SELECTED") return `${name}: অভিনন্দন! ভর্তি আবেদন ${i.appNo} ${cls}-এ নির্বাচিত হয়েছে।${d ? ` ভর্তির শেষ তারিখ ${d}।` : ""} ভর্তির নিয়ম আবেদনের কপিতে দেখুন।${contact}`;
      if (i.kind === "CALLED") return `${name}: অপেক্ষমাণ তালিকা থেকে ভর্তি আবেদন ${i.appNo} ${cls}-এ নির্বাচিত হয়েছে।${d ? ` ভর্তির শেষ তারিখ ${d}।` : " দ্রুত ভর্তি হোন।"}${contact}`;
      if (i.kind === "WAITING") return `${name}: ভর্তি আবেদন ${i.appNo} ${cls}-এর অপেক্ষমাণ তালিকায় ${smsInt(i.place ?? 0, locale)} নম্বরে আছে। আসন খালি হলে জানানো হবে।`;
      return `${name}: ভর্তি আবেদন ${i.appNo} ${cls}-এ এবার নির্বাচিত হয়নি।`;
    }
    if (i.kind === "REMIND") return `${name}: application ${i.appNo} (${cls}) — the last day to get admitted is ${d}. After it the seat goes to the next on the waiting list.${contact}`;
    if (i.kind === "LAST_DAY") return `${name}: application ${i.appNo} (${cls}) — today is the last day to get admitted. Otherwise the seat is cancelled.${contact}`;
    if (i.kind === "SELECTED") return `${name}: Congratulations! Application ${i.appNo} is selected for ${cls}.${d ? ` Last day to get admitted: ${d}.` : ""} See your copy for how to get admitted.${contact}`;
    if (i.kind === "CALLED") return `${name}: from the waiting list, application ${i.appNo} is now selected for ${cls}.${d ? ` Last day to get admitted: ${d}.` : " Please get admitted soon."}${contact}`;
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

// ── To staff: marks entry requests (T4.19) ─────────────────────────────────

const requestSelect = {
  id: true, status: true, note: true, extensionId: true,
  exam: { select: { name: true } },
  staff: { select: { nameBn: true, nameEn: true, phone: true, user: { select: { phone: true } } } },
  section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } },
  examSubject: { select: { subject: { select: { nameBn: true, nameEn: true } } } },
} satisfies Prisma.MarksExtensionRequestSelect;
type RequestForSms = Prisma.MarksExtensionRequestGetPayload<{ select: typeof requestSelect }>;

const staffName = (x: { nameBn: string | null; nameEn: string }, l: SmsLocale) => (l === "bn" && x.nameBn ? x.nameBn : x.nameEn);
function sheetText(r: RequestForSms, l: SmsLocale) {
  if (!r.section || !r.examSubject) return l === "bn" ? "সব শিট" : "all sheets";
  return `${smsClass(nameIn(r.section.class, l), r.section.name)}, ${nameIn(r.examSubject.subject, l)}`;
}

/** A teacher just asked to enter marks after the deadline: tell every active admin of the school. */
export async function marksRequestSms(sdb: SchoolDb, school: SmsSchool, requestId: number, now = new Date()): Promise<AutoSms> {
  const p = await prepare(sdb, "smsOnMarksRequest", "MARKS_REQUEST");
  if (!p) return { status: "off" };
  const r = await sdb.marksExtensionRequest.findUnique({ where: { id: requestId }, select: requestSelect });
  if (!r || r.status !== "PENDING") return { status: "nothing" };
  const admins = await sdb.user.findMany({
    where: { isActive: true, roles: { some: { role: "ADMIN" } } },
    select: { phone: true, staff: { select: { phone: true } } },
  });
  const phones = [...new Set(admins.map((a) => normalizeBdPhone(a.phone ?? "") ?? normalizeBdPhone(a.staff?.phone ?? "")).filter((x): x is string => !!x))];
  const body = tidySms(fillTemplate(p.body, { teacher_name: staffName(r.staff, p.locale), exam_name: r.exam.name, sheet: sheetText(r, p.locale), school_name: nameIn(school, p.locale) }).text);
  const items = phones.map((to) => ({ to, body, refKey: marksRequestKey(r.id, to) }));
  return send(sdb, school.id, "STAFF", items, admins.length - phones.length, daytime(now));
}

/** The admin answered a request: tell the teacher (approved until …, or declined with the note). */
export async function marksDecisionSms(sdb: SchoolDb, school: SmsSchool, requestId: number, now = new Date()): Promise<AutoSms> {
  const r = await sdb.marksExtensionRequest.findUnique({ where: { id: requestId }, select: requestSelect });
  if (!r || r.status === "PENDING") return { status: "nothing" };
  const approved = r.status === "APPROVED";
  const p = await prepare(sdb, "smsOnMarksRequest", approved ? "MARKS_APPROVED" : "MARKS_DECLINED");
  if (!p) return { status: "off" };
  const to = normalizeBdPhone(r.staff.phone ?? "") ?? normalizeBdPhone(r.staff.user?.phone ?? "");
  if (!to) return { status: "nothing" };
  const until = approved && r.extensionId ? (await sdb.marksExtension.findUnique({ where: { id: r.extensionId }, select: { until: true } }))?.until : null;
  const body = tidySms(fillTemplate(p.body, {
    teacher_name: staffName(r.staff, p.locale), exam_name: r.exam.name, sheet: sheetText(r, p.locale), school_name: nameIn(school, p.locale),
    until: until ? smsDateTime(until, p.locale) : "", note: smsNote(r.note, p.locale),
  }).text);
  return send(sdb, school.id, "STAFF", [{ to, body, refKey: marksDecisionKey(r.id) }], 0, daytime(now));
}

// ── To staff: leave (T8) ───────────────────────────────────────────────────

const leaveSelect = {
  id: true, status: true, note: true, from: true, to: true, days: true,
  type: { select: { nameBn: true, nameEn: true } },
  staff: { select: { nameBn: true, nameEn: true, phone: true, user: { select: { phone: true } } } },
} satisfies Prisma.LeaveRequestSelect;
type LeaveForSms = Prisma.LeaveRequestGetPayload<{ select: typeof leaveSelect }>;

function leaveVars(r: LeaveForSms, school: SmsSchool, l: SmsLocale) {
  return {
    staff_name: staffName(r.staff, l), leave_type: nameIn(r.type, l),
    from: smsDate(r.from.toISOString().slice(0, 10), l), to: smsDate(r.to.toISOString().slice(0, 10), l),
    leave_days: smsInt(r.days, l), note: smsNote(r.note, l), school_name: nameIn(school, l),
  };
}

/** A staff member applied for leave themselves: tell every active admin of the school. */
export async function leaveRequestSms(sdb: SchoolDb, school: SmsSchool, requestId: number, now = new Date()): Promise<AutoSms> {
  const p = await prepare(sdb, "smsOnLeaveRequest", "LEAVE_REQUEST");
  if (!p) return { status: "off" };
  const r = await sdb.leaveRequest.findUnique({ where: { id: requestId }, select: leaveSelect });
  if (!r || r.status !== "PENDING") return { status: "nothing" };
  const admins = await sdb.user.findMany({
    where: { isActive: true, roles: { some: { role: "ADMIN" } } },
    select: { phone: true, staff: { select: { phone: true } } },
  });
  const phones = [...new Set(admins.map((a) => normalizeBdPhone(a.phone ?? "") ?? normalizeBdPhone(a.staff?.phone ?? "")).filter((x): x is string => !!x))];
  const body = tidySms(fillTemplate(p.body, leaveVars(r, school, p.locale)).text);
  const items = phones.map((to) => ({ to, body, refKey: leaveRequestKey(r.id, to) }));
  return send(sdb, school.id, "STAFF", items, admins.length - phones.length, daytime(now));
}

/** The admin approved or declined: tell the staff member. */
export async function leaveDecisionSms(sdb: SchoolDb, school: SmsSchool, requestId: number, now = new Date()): Promise<AutoSms> {
  const r = await sdb.leaveRequest.findUnique({ where: { id: requestId }, select: leaveSelect });
  if (!r || (r.status !== "APPROVED" && r.status !== "DECLINED")) return { status: "nothing" };
  const p = await prepare(sdb, "smsOnLeaveRequest", r.status === "APPROVED" ? "LEAVE_APPROVED" : "LEAVE_DECLINED");
  if (!p) return { status: "off" };
  const to = normalizeBdPhone(r.staff.phone ?? "") ?? normalizeBdPhone(r.staff.user?.phone ?? "");
  if (!to) return { status: "nothing" };
  const body = tidySms(fillTemplate(p.body, leaveVars(r, school, p.locale)).text);
  return send(sdb, school.id, "STAFF", [{ to, body, refKey: leaveDecisionKey(r.id) }], 0, daytime(now));
}

// ── Student leave (T8.6) ───────────────────────────────────────────────────

const studentLeaveSelect = {
  id: true, status: true, note: true, from: true, to: true, days: true,
  enrollment: { select: { sectionId: true, sessionId: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, student: { select: studentSelect } } },
} satisfies Prisma.StudentLeaveSelect;
type StudentLeaveForSms = Prisma.StudentLeaveGetPayload<{ select: typeof studentLeaveSelect }>;

function studentLeaveVars(r: StudentLeaveForSms, school: SmsSchool, l: SmsLocale) {
  const e = r.enrollment;
  return {
    student_name: nameIn(e.student, l), class: smsClass(nameIn(e.class, l), e.section.name),
    from: smsDate(r.from.toISOString().slice(0, 10), l), to: smsDate(r.to.toISOString().slice(0, 10), l),
    leave_days: smsInt(r.days, l), note: smsNote(r.note, l), school_name: nameIn(school, l),
  };
}

/** A guardian applied: tell the section's class teacher, or every active admin when it has none. */
export async function studentLeaveRequestSms(sdb: SchoolDb, school: SmsSchool, requestId: number, now = new Date()): Promise<AutoSms> {
  const p = await prepare(sdb, "smsOnStudentLeave", "STUDENT_LEAVE_REQUEST");
  if (!p) return { status: "off" };
  const r = await sdb.studentLeave.findUnique({ where: { id: requestId }, select: studentLeaveSelect });
  if (!r || r.status !== "PENDING") return { status: "nothing" };
  const ct = await sdb.classTeacherAssignment.findFirst({
    where: { sectionId: r.enrollment.sectionId, sessionId: r.enrollment.sessionId, staff: { isActive: true } },
    select: { staff: { select: { phone: true, user: { select: { phone: true } } } } },
  });
  const people = ct
    ? [{ phone: ct.staff.phone, other: ct.staff.user?.phone ?? null }]
    : (await sdb.user.findMany({ where: { isActive: true, roles: { some: { role: "ADMIN" } } }, select: { phone: true, staff: { select: { phone: true } } } })).map((a) => ({ phone: a.phone, other: a.staff?.phone ?? null }));
  const phones = [...new Set(people.map((x) => normalizeBdPhone(x.phone ?? "") ?? normalizeBdPhone(x.other ?? "")).filter((x): x is string => !!x))];
  const body = tidySms(fillTemplate(p.body, studentLeaveVars(r, school, p.locale)).text);
  const items = phones.map((to) => ({ to, body, refKey: studentLeaveRequestKey(r.id, to) }));
  return send(sdb, school.id, "STAFF", items, people.length - phones.length, daytime(now));
}

/** The class teacher or admin answered: tell the student's guardian. */
export async function studentLeaveDecisionSms(sdb: SchoolDb, school: SmsSchool, requestId: number, now = new Date()): Promise<AutoSms> {
  const r = await sdb.studentLeave.findUnique({ where: { id: requestId }, select: studentLeaveSelect });
  if (!r || (r.status !== "APPROVED" && r.status !== "DECLINED")) return { status: "nothing" };
  await notifyStudentLeaveDecided(sdb, school.id, requestId); // T14.4
  const p = await prepare(sdb, "smsOnStudentLeave", r.status === "APPROVED" ? "STUDENT_LEAVE_APPROVED" : "STUDENT_LEAVE_DECLINED");
  if (!p) return { status: "off" };
  const to = guardianPhone(r.enrollment.student);
  if (!to) return { status: "nothing" };
  const body = tidySms(fillTemplate(p.body, studentLeaveVars(r, school, p.locale)).text);
  return send(sdb, school.id, "LEAVE", [{ to, body, refKey: studentLeaveDecisionKey(r.id) }], 0, daytime(now));
}

/** Leave was approved for days already marked absent: take back their SMS if still waiting. */
export async function cancelAbsenceSms(sdb: SchoolDb, schoolId: number, enrollmentId: number, dates: readonly string[]) {
  if (dates.length === 0) return;
  await cancelSms(sdb, schoolId, { refKeys: dates.map((d) => absentKey(enrollmentId, d)) }, "leave approved");
  await cancelSms(sdb, schoolId, { prefix: absentStreakPrefix(enrollmentId) }, "leave approved");
}

// ── To staff: their profile (T11.5) ────────────────────────────────────────

const CHANGE_WORDS: Record<string, { bn: string; en: string }> = {
  CONTACT: { bn: "যোগাযোগের তথ্য", en: "contact details" },
  ADDRESS: { bn: "ঠিকানা", en: "address" },
  EDUCATION: { bn: "শিক্ষাগত যোগ্যতা", en: "education" },
  TRAINING: { bn: "প্রশিক্ষণ", en: "training" },
};
const changeSelect = {
  id: true, kind: true, status: true, note: true,
  staff: { select: { nameBn: true, nameEn: true, phone: true, user: { select: { phone: true } } } },
} satisfies Prisma.StaffChangeRequestSelect;

async function adminPhones(sdb: SchoolDb) {
  const admins = await sdb.user.findMany({ where: { isActive: true, roles: { some: { role: "ADMIN" } } }, select: { phone: true, staff: { select: { phone: true } } } });
  return { count: admins.length, phones: [...new Set(admins.map((a) => normalizeBdPhone(a.phone ?? "") ?? normalizeBdPhone(a.staff?.phone ?? "")).filter((x): x is string => !!x))] };
}

/** A staff member asked to change their profile: tell every active admin. */
export async function profileRequestSms(sdb: SchoolDb, school: SmsSchool, requestId: number, now = new Date()): Promise<AutoSms> {
  const p = await prepare(sdb, "smsOnProfileChange", "PROFILE_REQUEST");
  if (!p) return { status: "off" };
  const r = await sdb.staffChangeRequest.findUnique({ where: { id: requestId }, select: changeSelect });
  if (!r || r.status !== "PENDING") return { status: "nothing" };
  const { count, phones } = await adminPhones(sdb);
  const body = tidySms(fillTemplate(p.body, { staff_name: staffName(r.staff, p.locale), change: CHANGE_WORDS[r.kind][p.locale], school_name: nameIn(school, p.locale) }).text);
  return send(sdb, school.id, "STAFF", phones.map((to) => ({ to, body, refKey: `profile-ask:${r.id}:${to}` })), count - phones.length, daytime(now));
}

/** The office approved or declined: tell the staff member. */
export async function profileDecisionSms(sdb: SchoolDb, school: SmsSchool, requestId: number, now = new Date()): Promise<AutoSms> {
  const r = await sdb.staffChangeRequest.findUnique({ where: { id: requestId }, select: changeSelect });
  if (!r || (r.status !== "APPROVED" && r.status !== "DECLINED")) return { status: "nothing" };
  const p = await prepare(sdb, "smsOnProfileChange", r.status === "APPROVED" ? "PROFILE_APPROVED" : "PROFILE_DECLINED");
  if (!p) return { status: "off" };
  const to = normalizeBdPhone(r.staff.phone ?? "") ?? normalizeBdPhone(r.staff.user?.phone ?? "");
  if (!to) return { status: "nothing" };
  const body = tidySms(fillTemplate(p.body, { staff_name: staffName(r.staff, p.locale), change: CHANGE_WORDS[r.kind][p.locale], note: smsNote(r.note, p.locale), school_name: nameIn(school, p.locale) }).text);
  return send(sdb, school.id, "STAFF", [{ to, body, refKey: `profile-decide:${r.id}` }], 0, daytime(now));
}

/**
 * A staff member's salary account was changed (or removed): tell them and every admin, at once —
 * a stolen login must not move a salary quietly. `stamp` tells one change from the next.
 */
export async function bankChangedSms(sdb: SchoolDb, school: SmsSchool, staffId: number, stamp: string): Promise<AutoSms> {
  const p = await prepare(sdb, "smsOnProfileChange", "BANK_CHANGED");
  if (!p) return { status: "off" };
  const st = await sdb.staff.findUnique({ where: { id: staffId }, select: { nameBn: true, nameEn: true, phone: true, bankAccountLast4: true, user: { select: { phone: true } } } });
  if (!st) return { status: "nothing" };
  const { count, phones } = await adminPhones(sdb);
  const own = normalizeBdPhone(st.phone ?? "") ?? normalizeBdPhone(st.user?.phone ?? "");
  const to = [...new Set([...(own ? [own] : []), ...phones])];
  const account = st.bankAccountLast4 ? `••••${st.bankAccountLast4}` : p.locale === "bn" ? "মুছে ফেলা হয়েছে" : "removed";
  const body = tidySms(fillTemplate(p.body, { staff_name: staffName(st, p.locale), account, school_name: nameIn(school, p.locale) }).text);
  return send(sdb, school.id, "STAFF", to.map((x) => ({ to: x, body, refKey: `bank:${staffId}:${stamp}:${x}` })), count - phones.length + (own ? 0 : 1), null);
}

/**
 * T23.6 time attendance: the child reached school / left, from the machines' punches. The caller
 * (the scheduler's job) checks the school's switch (TimeAttendanceSetting.smsArrival /
 * smsDeparture) and passes today's first / last punch per enrollment; each goes once a day
 * (refKey), at once, with the school's template and credits as always. A demo school sends none
 * (the queue refuses).
 */
export async function punchSms(sdb: SchoolDb, school: SmsSchool, kind: "ARRIVED" | "DEPARTED", ymd: string, list: readonly { enrollmentId: number; at: Date }[]): Promise<AutoSms> {
  if (!list.length) return { status: "nothing" };
  const keyOf = kind === "ARRIVED" ? arrivedKey : departedKey;
  // the ones already queued or sent aren't looked up again (send() checks too)
  const had = new Set((await sdb.smsMessage.findMany({ where: { refKey: { in: list.map((x) => keyOf(x.enrollmentId, ymd)) }, status: { not: "CANCELLED" } }, select: { refKey: true } })).map((h) => h.refKey));
  const due = list.filter((x) => !had.has(keyOf(x.enrollmentId, ymd)));
  if (!due.length) return { status: "nothing" };
  const setting = await sdb.schoolSetting.findFirst({ select: { defaultLocale: true } });
  const locale = smsLocale(setting?.defaultLocale);
  const body = await templateBody(sdb, kind, locale);
  const rows = await sdb.enrollment.findMany({
    where: { id: { in: due.map((x) => x.enrollmentId) } },
    select: { id: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, student: { select: studentSelect } },
  });
  const atOf = new Map(due.map((x) => [x.enrollmentId, x.at]));
  let noPhone = 0;
  const items: SmsItem[] = [];
  for (const e of rows) {
    const to = guardianPhone(e.student);
    if (!to || e.student.status !== "ACTIVE") {
      noPhone += to ? 0 : 1;
      continue;
    }
    const vars = { student_name: nameIn(e.student, locale), class: smsClass(nameIn(e.class, locale), e.section.name), time: smsTime(atOf.get(e.id)!, locale), date: smsDate(ymd, locale), school_name: nameIn(school, locale) };
    items.push({ to, body: fillTemplate(body, vars).text, refKey: keyOf(e.id, ymd) });
  }
  return send(sdb, school.id, "ATTENDANCE", items, noPhone, null);
}
