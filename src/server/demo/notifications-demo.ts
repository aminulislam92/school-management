// Development only (T14.6): made-up notifications so the bell has something to show — for the
// staff (by permission, as the real events do) and for the logins of a few active students and
// their guardians. Each has a "demo:" refKey, so running it again adds nothing; over the last
// three days, the older half already read. A person's switched-off groups are honoured (notify).
import { STAFF_ROLES } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { notify, type NotifyInput } from "@/server/notifications/notify";
import { portalUsers } from "@/server/notifications/portal-events";

const H = 3_600_000;

export async function fillNotificationsDemo(schoolId: number, now = new Date()) {
  const sdb = forSchool(schoolId);
  const students = await sdb.student.findMany({ where: { status: "ACTIVE" }, orderBy: { id: "asc" }, take: 3, select: { id: true, nameBn: true } });
  const logins = await portalUsers(sdb, students.map((s) => s.id));
  const [a, b, c] = students.map((s) => s.nameBn);

  const staff: (Omit<NotifyInput, "schoolId" | "refKey" | "at"> & { h: number })[] = [
    { h: 1, to: { permission: "leave.approve" }, kind: "leave.requested", params: { name: "মোছা. রোকসানা খাতুন" }, link: "/admin/leave/requests" },
    { h: 3, to: { permission: "admission.manage" }, kind: "admission.applied", params: { name: "তানভীর আহমেদ", appNo: "A-2027-0012" }, link: "/admin/admission" },
    { h: 6, to: { permission: "report.finance" }, kind: "fee.paidOnline", params: { name: a ?? "আরিফ হোসেন", amount: 1500 }, link: "/admin/fees/online" },
    { h: 20, to: { permission: "staff.manage" }, kind: "change.requested", params: { name: "মো. কামরুল ইসলাম" }, link: "/admin/staff/requests" },
    { h: 30, to: { permission: "exam.manage" }, kind: "marks.requested", params: { name: "শাহনাজ পারভীন", exam: "অর্ধবার্ষিক পরীক্ষা" }, link: "/admin/exams" },
    { h: 50, to: { permission: "settings.manage" }, kind: "sms.lowCredit", params: { n: 85 }, link: "/admin/sms/send" },
    { h: 60, to: { roles: STAFF_ROLES }, kind: "notice.published", params: { title: "শীতকালীন ছুটির নোটিশ" }, link: "/admin/notices" },
  ];
  let added = 0;
  for (const [i, n] of staff.entries()) {
    added += await sdb.$transaction((tx) => notify(tx, { ...n, schoolId, refKey: `demo:staff:${i}`, at: new Date(now.getTime() - n.h * H) }));
  }

  const family = students.flatMap((s, i) => {
    const to = { userIds: logins.get(s.id) ?? [] };
    const rows: { h: number; to: typeof to; kind: NotifyInput["kind"]; params: Record<string, string | number>; link: string }[] = [
      { h: 2 + i, to, kind: "attendance.absent", params: { name: s.nameBn }, link: "/portal/attendance" },
      { h: 8 + i, to, kind: "fee.due", params: { name: s.nameBn, amount: 1200 }, link: "/portal/fees" },
      { h: 26 + i, to, kind: "result.published", params: { name: s.nameBn, exam: "অর্ধবার্ষিক পরীক্ষা" }, link: "/portal/results" },
      { h: 48 + i, to, kind: "fee.receipt", params: { name: s.nameBn, amount: 800, receipt: `R-DEMO-${s.id}` }, link: "/portal/payments" },
      { h: 70 + i, to, kind: "notice.published", params: { title: "বার্ষিক ক্রীড়া প্রতিযোগিতা" }, link: "/portal/notices" },
    ];
    return rows.map((n, k) => ({ ...n, ref: `demo:family:${s.id}:${k}` }));
  });
  for (const n of family) {
    if (n.to.userIds.length) added += await sdb.$transaction((tx) => notify(tx, { schoolId, to: n.to, kind: n.kind, params: n.params, link: n.link, refKey: n.ref, at: new Date(now.getTime() - n.h * H) }));
  }

  // the older half already read
  await sdb.notification.updateMany({ where: { refKey: { startsWith: "demo:" }, readAt: null, createdAt: { lt: new Date(now.getTime() - 24 * H) } }, data: { readAt: now } });
  return { added, families: students.filter((s) => (logins.get(s.id) ?? []).length).map((s) => s.nameBn), names: [a, b, c].filter(Boolean) };
}
