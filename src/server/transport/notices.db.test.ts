// npm run test:db — messages to a route's families and the portal's bus page (T17.4): the riders
// of the route (or one stop) are told on the bell once per login; SMS only when asked, by someone
// who may, credits all-or-nothing; the portal shows the child's route, stop, vehicle, driver and
// the route's messages (the whole route's and their stop's).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { routeNotices, sendRouteNotice } from "./notices";
import { familyRide } from "./portal";

const run = Date.now().toString(36);
let S: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const admin = () => ({ id: id.admin, roles: ["ADMIN" as const] });
const office = () => ({ id: id.office, roles: ["OFFICE_STAFF" as const] });

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `tn-${run}`, nameBn: "বার্তা স্কুল", nameEn: "Notice School", levels: [] } })).id;
  await db.schoolSetting.create({ data: { schoolId: S, weeklyHolidays: ["FRI"], smsCreditBalance: 0 } });
  id.admin = (await db.user.create({ data: { schoolId: S, email: `tn-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  id.office = (await db.user.create({ data: { schoolId: S, email: `tno-${run}@x.test`, roles: { create: [{ role: "OFFICE_STAFF" }] } } })).id;
  id.guardianUser = (await db.user.create({ data: { schoolId: S, email: `tng-${run}@x.test`, roles: { create: [{ role: "GUARDIAN" }] } } })).id;
  const session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "তৃতীয়", nameEn: "Three", level: "PRIMARY", order: 3 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: cls, name: "ক" } })).id;
  // one guardian (with a login) of two children; a third child's guardian has no login
  const g = (await db.guardian.create({ data: { schoolId: S, name: "অভিভাবক", phone: "01711000201", userId: id.guardianUser } })).id;
  const g3 = (await db.guardian.create({ data: { schoolId: S, name: "অন্য অভিভাবক", phone: "01711000203" } })).id;
  for (const n of [1, 2, 3]) {
    const s = await db.student.create({ data: { schoolId: S, studentCode: `tn-${run}-${n}`, nameBn: `শিশু ${n}`, nameEn: `C${n}`, dateOfBirth: new Date("2018-01-01"), gender: "FEMALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
    await db.studentGuardian.create({ data: { studentId: s.id, guardianId: n === 3 ? g3 : g, relation: "FATHER", isPrimary: true } });
    id[`e${n}`] = (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: session, classId: cls, sectionId: sec, roll: n } })).id;
  }
  const v = (await db.vehicle.create({ data: { schoolId: S, number: `N-${run}`, seats: 30, kind: "MINIBUS", driverName: "করিম", driverPhone: "01811000100" } })).id;
  id.route = (await db.transportRoute.create({ data: { schoolId: S, name: "মিরপুর", vehicleId: v, morningStart: "06:45" } })).id;
  id.a = (await db.routeStop.create({ data: { schoolId: S, routeId: id.route, position: 1, name: "ক-থামা", morningTime: "06:55" } })).id;
  id.b = (await db.routeStop.create({ data: { schoolId: S, routeId: id.route, position: 2, name: "খ-থামা" } })).id;
  for (const [e, stop] of [[id.e1, id.a], [id.e2, id.b], [id.e3, id.b]]) {
    await db.transportAssignment.create({ data: { schoolId: S, enrollmentId: e, routeId: id.route, stopId: stop, startedOn: new Date("2026-02-01"), createdById: id.admin } });
  }
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.notification.deleteMany({ where });
  await db.smsMessage.deleteMany({ where });
  await db.smsCreditTransaction.deleteMany({ where });
  await db.transportNotice.deleteMany({ where });
  await db.transportAssignment.deleteMany({ where });
  await db.routeStop.deleteMany({ where });
  await db.transportRoute.deleteMany({ where });
  await db.vehicle.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.studentGuardian.deleteMany({ where: { student: where } });
  await db.guardian.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("messages to a route's families (T17.4)", () => {
  it("the bell: once per login; SMS refused without credits, or for someone who may not send SMS", async () => {
    const r = await sendRouteNotice(sdb(), S, admin(), id.route, { body: "বাস আজ ২০ মিনিট দেরিতে", stopId: null, sms: true });
    expect(r).toMatchObject({ ok: true, told: 1, sms: { error: "credits", needed: 2, balance: 0 } }); // two guardian phones, one bell login
    const bell = await db.notification.findMany({ where: { schoolId: S }, select: { userId: true, kind: true, params: true, link: true } });
    expect(bell).toEqual([{ userId: id.guardianUser, kind: "transport.notice", params: { route: "মিরপুর", text: "বাস আজ ২০ মিনিট দেরিতে" }, link: "/portal/transport" }]);
    expect(await sendRouteNotice(sdb(), S, office(), id.route, { body: "আবার", stopId: null, sms: true })).toMatchObject({ ok: true, sms: { error: "notAllowed" } });
    expect(await db.smsMessage.count({ where: { schoolId: S } })).toBe(0);
  });

  it("one stop: only its riders; SMS to their first guardian with credits; another route's stop refused", async () => {
    await db.schoolSetting.update({ where: { schoolId: S }, data: { smsCreditBalance: 10 } });
    const r = await sendRouteNotice(sdb(), S, admin(), id.route, { body: "খ-থামায় আজ বাস যাবে না", stopId: id.b, sms: true });
    expect(r).toMatchObject({ ok: true, told: 1, sms: { queued: 2, credits: 2 } });
    const sms = await db.smsMessage.findMany({ where: { schoolId: S }, orderBy: { to: "asc" }, select: { to: true, body: true, purpose: true } });
    expect(sms).toEqual([
      { to: "01711000201", body: "মিরপুর (খ-থামা): খ-থামায় আজ বাস যাবে না", purpose: "NOTICE" },
      { to: "01711000203", body: "মিরপুর (খ-থামা): খ-থামায় আজ বাস যাবে না", purpose: "NOTICE" },
    ]);
    expect(await sendRouteNotice(sdb(), S, admin(), id.route, { body: "x x", stopId: 999999, sms: false })).toEqual({ ok: false, error: "stopId" });
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "TransportNotice", action: "SEND" } })).toBe(3);
  });

  it("the portal: the child's route, stop and its times, the vehicle and driver, the messages for the route and their stop", async () => {
    const ride = await familyRide(sdb(), id.e1);
    expect([ride?.route.name, ride?.stopId, ride?.route.vehicle?.driverPhone, ride?.route.stops.map((s) => [s.name, s.morningTime])]).toEqual(["মিরপুর", id.a, "01811000100", [["ক-থামা", "06:55"], ["খ-থামা", null]]]);
    // ক-থামা's child sees the whole route's two, not খ-থামা's
    expect(ride?.notices.map((n) => n.body)).toEqual(["আবার", "বাস আজ ২০ মিনিট দেরিতে"]);
    expect((await routeNotices(sdb(), id.route, { stopId: id.b })).map((n) => n.body)).toEqual(["খ-থামায় আজ বাস যাবে না", "আবার", "বাস আজ ২০ মিনিট দেরিতে"]);
    expect(await familyRide(forSchool(S), 999999)).toBeNull();
  });
});
