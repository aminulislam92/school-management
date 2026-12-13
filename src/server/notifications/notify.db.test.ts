// npm run test:db — the bell's notifications (T14.1): to named users and by permission, active and
// this school's only, never the one who did it; one refKey once; the bell, the list, mark read
// (one's own only); old ones go.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { bell, listNotifications, markRead, notify, purgeOldNotifications } from "./notify";
import { pendingWork } from "./pending-work";

const run = Date.now().toString(36);
let S: number;
let other: number;
const u: Record<string, number> = {};
const sdb = () => forSchool(S);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `nt-${run}`, nameBn: "বেল স্কুল", nameEn: "Bell School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `nt2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  const user = async (key: string, schoolId: number, roles: ("ADMIN" | "TEACHER" | "ACCOUNTANT" | "GUARDIAN")[], isActive = true) => {
    u[key] = (await db.user.create({ data: { schoolId, email: `${key}-${run}@x.test`, isActive, roles: { create: roles.map((role) => ({ role })) } } })).id;
  };
  await user("admin", S, ["ADMIN"]);
  await user("admin2", S, ["ADMIN"]);
  await user("off", S, ["ADMIN"], false);
  await user("teacher", S, ["TEACHER"]);
  await user("guardian", S, ["GUARDIAN"]);
  await user("theirs", other, ["ADMIN"]);
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.notification.deleteMany({ where });
    await db.leaveRequest.deleteMany({ where });
    await db.leaveType.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.user.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
});

describe("notifications (T14.1)", () => {
  it("by permission: the school's active admins, not the one who did it, not another school's", async () => {
    const n = await sdb().$transaction((tx) => notify(tx, { schoolId: S, to: { permission: "leave.approve", except: u.admin2 }, kind: "leave.requested", params: { name: "রহিম" }, link: "/admin/leave/requests", refKey: "leave:1" }));
    expect(n).toBe(1);
    const rows = await db.notification.findMany({ where: { kind: "leave.requested", schoolId: { in: [S, other] } }, select: { userId: true, schoolId: true, params: true, link: true } });
    expect(rows).toEqual([{ userId: u.admin, schoolId: S, params: { name: "রহিম" }, link: "/admin/leave/requests" }]);
    // the same event again: nobody twice
    expect(await sdb().$transaction((tx) => notify(tx, { schoolId: S, to: { permission: "leave.approve" }, kind: "leave.requested", refKey: "leave:1" }))).toBe(1); // only admin2 is new
  });

  it("to named users: only this school's (another school's id is ignored)", async () => {
    const n = await sdb().$transaction((tx) => notify(tx, { schoolId: S, to: { userIds: [u.teacher, u.guardian, u.theirs] }, kind: "notice.published", params: { title: "ছুটি" } }));
    expect(n).toBe(2);
    expect(await db.notification.count({ where: { userId: u.theirs } })).toBe(0);
  });

  it("the bell, the list and mark read — one's own only", async () => {
    const b = await bell(sdb(), u.admin);
    expect([b.unread, b.rows.map((r) => r.kind)]).toEqual([1, ["leave.requested"]]);
    const mine = b.rows[0].id;
    expect(await markRead(sdb(), u.teacher, [mine])).toBe(0); // not the teacher's
    expect(await markRead(sdb(), u.admin, [mine])).toBe(1);
    expect((await bell(sdb(), u.admin)).unread).toBe(0);
    expect((await listNotifications(sdb(), u.teacher, { page: 1, unread: true })).total).toBe(1);
    expect(await markRead(sdb(), u.teacher, "all")).toBe(1);
    expect((await listNotifications(sdb(), u.teacher, { page: 1 })).rows[0].readAt).not.toBeNull();
    expect((await bell(forSchool(other), u.admin)).rows).toEqual([]); // through another school: nothing
  });

  it("T14.6 a group switched off isn't written for that person; others still get it", async () => {
    await db.user.update({ where: { id: u.admin2 }, data: { notificationsOff: ["work"] } });
    const n = await sdb().$transaction((tx) => notify(tx, { schoolId: S, to: { permission: "leave.approve" }, kind: "leave.requested", refKey: "leave:off" }));
    expect(n).toBe(1);
    expect(await db.notification.count({ where: { userId: u.admin2, refKey: "leave:off" } })).toBe(0);
    // another group still comes
    expect(await sdb().$transaction((tx) => notify(tx, { schoolId: S, to: { userIds: [u.admin2] }, kind: "sms.lowCredit", params: { n: 5 } }))).toBe(1);
    await db.notification.deleteMany({ where: { refKey: "leave:off" } });
    await db.notification.deleteMany({ where: { kind: "sms.lowCredit" } });
    await db.user.update({ where: { id: u.admin2 }, data: { notificationsOff: [] } });
  });

  it("older than 90 days go", async () => {
    await db.notification.updateMany({ where: { userId: u.guardian }, data: { createdAt: new Date("2026-01-01") } });
    expect(await purgeOldNotifications(new Date("2026-06-01"))).toBeGreaterThanOrEqual(1);
    expect(await db.notification.count({ where: { userId: u.guardian } })).toBe(0);
  });

  it("T14.5 waiting for you: a leave request waits for the admins, not the teacher; gone once answered", async () => {
    const type = (await db.leaveType.create({ data: { schoolId: S, nameBn: "নৈমিত্তিক", nameEn: `Casual ${run}` } })).id;
    const staff = (await db.staff.create({ data: { schoolId: S, nameEn: "Rahim", designation: "Teacher", phone: "01711999001", userId: u.teacher } })).id;
    const r = await db.leaveRequest.create({ data: { schoolId: S, staffId: staff, typeId: type, from: new Date("2026-12-01"), to: new Date("2026-12-01"), days: 1, reason: "x", requestedById: u.teacher } });
    expect((await pendingWork(sdb(), S, { id: u.admin, roles: ["ADMIN"] }, "2026-11-22")).filter((w) => w.key === "leaveRequests")).toEqual([{ key: "leaveRequests", n: 1, link: "/admin/leave/requests" }]);
    expect((await pendingWork(sdb(), S, { id: u.teacher, roles: ["TEACHER"] }, "2026-11-22")).some((w) => w.key === "leaveRequests")).toBe(false);
    await db.leaveRequest.update({ where: { id: r.id }, data: { status: "APPROVED" } });
    expect((await pendingWork(sdb(), S, { id: u.admin, roles: ["ADMIN"] }, "2026-11-22")).some((w) => w.key === "leaveRequests")).toBe(false);
  });
});
