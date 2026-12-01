// The bell for guardians and students (T14.4): a child's absence, a receipt, a result (at its
// publish time), a leave answer, new fees, a notice, the week's class plans (T15.4), new homework (T15.7). Each goes to the child's own login (a
// student who logs in) and every guardian of the child who has a login — only a studying child.
// Called next to the automatic SMS (sms/auto.ts), before its SMS settings: the bell doesn't
// need the SMS module or credits. Always `sdb`.
import "server-only";
import type { NoticeAudience } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import type { NotificationKind } from "./notification-kinds";
import { notify, type NotifyTx } from "./notify";

type Tx = NotifyTx & { student: SchoolDb["student"] };

/** Each studying student's portal logins: their own and their guardians'. */
export async function portalUsers(tx: Pick<SchoolDb, "student">, studentIds: readonly number[]): Promise<Map<number, number[]>> {
  if (studentIds.length === 0) return new Map();
  const rows = await tx.student.findMany({
    where: { id: { in: [...new Set(studentIds)] }, status: "ACTIVE" },
    select: { id: true, userId: true, guardians: { select: { guardian: { select: { userId: true } } } } },
  });
  return new Map(rows.map((s) => [s.id, [s.userId, ...s.guardians.map((g) => g.guardian.userId)].filter((x): x is number => x !== null)]));
}

/** One notification per child (to that child's logins). */
async function tellEach(tx: Tx, schoolId: number, items: { studentId: number; kind: NotificationKind; params: Record<string, string | number>; link: string; refKey: string; at?: Date }[], except?: number | null) {
  const users = await portalUsers(tx, items.map((i) => i.studentId));
  let n = 0;
  for (const i of items) {
    const ids = users.get(i.studentId) ?? [];
    if (ids.length) n += await notify(tx, { schoolId, to: { userIds: ids, except }, kind: i.kind, params: i.params, link: i.link, refKey: i.refKey, at: i.at });
  }
  return n;
}

export const absentRef = (enrollmentId: number, date: string) => `absent:${enrollmentId}:${date}`;

/** Attendance saved for today: the newly absent are told; marked present again, theirs goes. */
export async function notifyAbsence(sdb: SchoolDb, schoolId: number, input: { date: string; nowAbsent: number[]; noLongerAbsent: number[] }) {
  if (input.noLongerAbsent.length) await sdb.notification.deleteMany({ where: { refKey: { in: input.noLongerAbsent.map((id) => absentRef(id, input.date)) } } });
  if (input.nowAbsent.length === 0) return 0;
  const rows = await sdb.enrollment.findMany({ where: { id: { in: input.nowAbsent } }, select: { id: true, student: { select: { id: true, nameBn: true } } } });
  return tellEach(sdb, schoolId, rows.map((e) => ({ studentId: e.student.id, kind: "attendance.absent" as const, params: { name: e.student.nameBn }, link: "/portal/attendance", refKey: absentRef(e.id, input.date) })));
}

/** A receipt made (at the office, online, at admission). */
export async function notifyReceipt(sdb: SchoolDb, schoolId: number, paymentId: number) {
  const p = await sdb.payment.findUnique({ where: { id: paymentId }, select: { id: true, status: true, receiptNo: true, amount: true, enrollment: { select: { student: { select: { id: true, nameBn: true } } } } } });
  if (!p || p.status !== "VALID") return 0;
  return tellEach(sdb, schoolId, [{ studentId: p.enrollment.student.id, kind: "fee.receipt", params: { name: p.enrollment.student.nameBn, amount: Number(p.amount.toString()), receipt: p.receiptNo }, link: `/portal/payments/${p.id}`, refKey: `receipt:${p.id}` }]);
}

export const resultRefPrefix = (batchId: number) => `result:${batchId}:`;

/** A result published, now or at a set time (the bell shows it from then on). */
export async function notifyResult(sdb: SchoolDb, schoolId: number, batchId: number) {
  const b = await sdb.resultBatch.findUnique({ where: { id: batchId }, select: { status: true, kind: true, publishedAt: true, exam: { select: { name: true } } } });
  if (!b || b.status !== "PUBLISHED" || !b.publishedAt) return 0;
  const results = await sdb.result.findMany({ where: { batchId }, select: { id: true, enrollment: { select: { student: { select: { id: true, nameBn: true } } } } } });
  const exam = b.kind === "FINAL" || !b.exam ? "FINAL" : b.exam.name; // the message words "FINAL" in the reader's language
  return tellEach(sdb, schoolId, results.map((r) => ({
    studentId: r.enrollment.student.id, kind: "result.published" as const, params: { name: r.enrollment.student.nameBn, exam }, link: `/portal/results/${r.id}`, refKey: `${resultRefPrefix(batchId)}${r.id}`, at: b.publishedAt!,
  })));
}
/** The result's time moved: its notifications move with it (unread again). */
export const moveResultNotifications = (sdb: SchoolDb, batchId: number, at: Date) =>
  sdb.notification.updateMany({ where: { refKey: { startsWith: resultRefPrefix(batchId) } }, data: { createdAt: at, readAt: null } });
/** The result taken back: so are its notifications. */
export const cancelResultNotifications = (sdb: SchoolDb, batchId: number) => sdb.notification.deleteMany({ where: { refKey: { startsWith: resultRefPrefix(batchId) } } });

/** The class teacher's or office's answer to a guardian's leave application. */
export async function notifyStudentLeaveDecided(sdb: SchoolDb, schoolId: number, requestId: number) {
  const r = await sdb.studentLeave.findUnique({ where: { id: requestId }, select: { id: true, status: true, decidedById: true, enrollment: { select: { student: { select: { id: true, nameBn: true } } } } } });
  if (!r || (r.status !== "APPROVED" && r.status !== "DECLINED")) return 0;
  return tellEach(sdb, schoolId, [{ studentId: r.enrollment.student.id, kind: "studentLeave.decided", params: { name: r.enrollment.student.nameBn, status: r.status }, link: "/portal/leave", refKey: `sleave-decided:${r.id}` }], r.decidedById);
}

/** New fees: invoices made since `since` (one run), per child, the total. */
export async function notifyNewInvoices(sdb: SchoolDb, schoolId: number, since: Date) {
  const rows = await sdb.invoice.findMany({ where: { createdAt: { gte: since }, status: { not: "CANCELLED" } }, select: { totalAmount: true, enrollmentId: true, enrollment: { select: { student: { select: { id: true, nameBn: true } } } } } });
  const per = new Map<number, { studentId: number; name: string; total: number }>();
  for (const r of rows) {
    const x = per.get(r.enrollmentId) ?? { studentId: r.enrollment.student.id, name: r.enrollment.student.nameBn, total: 0 };
    x.total += Math.round(Number(r.totalAmount.toString()) * 100);
    per.set(r.enrollmentId, x);
  }
  const stamp = since.toISOString().slice(0, 16);
  return tellEach(sdb, schoolId, [...per].map(([enrollmentId, x]) => ({ studentId: x.studentId, kind: "fee.due" as const, params: { name: x.name, amount: x.total / 100 }, link: "/portal/fees", refKey: `invoices:${enrollmentId}:${stamp}` })));
}

/** A notice for families, published: the students it is for (studying this session) and their guardians. */
export async function notifyNoticeFamilies(tx: Tx & { enrollment: SchoolDb["enrollment"] }, schoolId: number, notice: { id: number; title: string; audience: NoticeAudience; classId: number | null; sectionId: number | null }, actorId: number) {
  if (notice.audience === "STAFF") return 0;
  const scope = notice.audience === "CLASS" && notice.classId ? { classId: notice.classId } : notice.audience === "SECTION" && notice.sectionId ? { sectionId: notice.sectionId } : {};
  const enrolled = await tx.enrollment.findMany({ where: { status: "ACTIVE", session: { isCurrent: true }, ...scope }, select: { studentId: true } });
  const users = await portalUsers(tx, enrolled.map((e) => e.studentId));
  const ids = [...new Set([...users.values()].flat())];
  if (ids.length === 0) return 0;
  return notify(tx, { schoolId, to: { userIds: ids, except: actorId }, kind: "notice.published", params: { title: notice.title }, link: "/portal/notices", refKey: `notice:${notice.id}` });
}

export const weekPlansRef = (enrollmentId: number, saturday: string) => `lesson-week:${enrollmentId}:${saturday}`;

/** A section's class plans for a week are out (T15.4): each studying child's logins, once per child and week. */
export async function notifyWeekPlans(sdb: SchoolDb, schoolId: number, input: { sectionId: number; saturday: string; subjects: number; at?: Date }) {
  const enrolled = await sdb.enrollment.findMany({ where: { sectionId: input.sectionId, status: "ACTIVE", session: { isCurrent: true } }, select: { id: true, student: { select: { id: true, nameBn: true } } } });
  return tellEach(sdb, schoolId, enrolled.map((e) => ({
    studentId: e.student.id, kind: "lessonPlan.week" as const, params: { name: e.student.nameBn, count: input.subjects },
    link: `/portal/lesson-plans?week=${input.saturday}`, refKey: weekPlansRef(e.id, input.saturday), at: input.at,
  })));
}

export const homeworkRef = (homeworkId: number) => `homework:${homeworkId}`;

/** New homework (T15.7): the section's studying children's logins, once; not the one who gave it. */
export async function notifyHomework(tx: Tx & { enrollment: SchoolDb["enrollment"] }, schoolId: number, hw: { id: number; sectionId: number; subject: string; title: string }, actorId: number) {
  const enrolled = await tx.enrollment.findMany({ where: { sectionId: hw.sectionId, status: "ACTIVE", session: { isCurrent: true } }, select: { studentId: true } });
  const users = await portalUsers(tx, enrolled.map((e) => e.studentId));
  const ids = [...new Set([...users.values()].flat())];
  if (ids.length === 0) return 0;
  return notify(tx, { schoolId, to: { userIds: ids, except: actorId }, kind: "homework.assigned", params: { subject: hw.subject, title: hw.title.slice(0, 120) }, link: "/portal/homework", refKey: homeworkRef(hw.id) });
}
