// npm run test:db — who rides (T17.2): a studying student on one route at a time, from one of its
// stops; never more than the seats; moving and ending (logged); a stop someone rides from can't go
// (one once used is switched off); seats can't drop below the riders; a TC ends the ride.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { issueTc } from "@/server/students/leaving";
import { TcInput } from "@/server/students/leaving-schema";
import { assignRider, endRider, moveRider, routeRiders } from "./riders";
import { saveRoute, saveVehicle } from "./transport";
import type { RouteInput, VehicleInput } from "./transport-schema";

const run = Date.now().toString(36);
const TODAY = "2026-12-05";
let S: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const code = (n: number) => `rd-${run}-${n}`;
const bus: VehicleInput = { number: `ঢাকা-${run}`, kind: "MINIBUS", seats: 2, driverName: null, driverPhone: null, helperName: null, helperPhone: null, fitnessUntil: null, taxTokenUntil: null, routePermitUntil: null, insuranceUntil: null, notes: null };
const stops = (...names: string[]) => names.map((name) => ({ name, morningTime: null, afternoonTime: null }));
let mirpur: RouteInput;
const stopId = async (routeId: number, name: string) => (await db.routeStop.findFirstOrThrow({ where: { routeId, name } })).id;
const add = (n: number, stop: number, routeId = id.route, on = TODAY) => assignRider(sdb(), S, id.admin, routeId, { studentCode: code(n), stopId: stop, startedOn: on });

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `rd-${run}`, nameBn: "বাস স্কুল", nameEn: "Bus School", levels: [] } })).id;
  id.admin = (await db.user.create({ data: { schoolId: S, email: `rd-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  const session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "পঞ্চম", nameEn: "Five", level: "PRIMARY", order: 5 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: cls, name: "ক" } })).id;
  for (const n of [1, 2, 3, 4]) {
    const s = await db.student.create({ data: { schoolId: S, studentCode: code(n), nameBn: `ছাত্র ${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2016-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01"), status: n === 4 ? "LEFT" : "ACTIVE" } });
    await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: session, classId: cls, sectionId: sec, roll: n, status: n === 4 ? "LEFT" : "ACTIVE" } });
    id[`s${n}`] = s.id;
  }
  const v = await saveVehicle(sdb(), S, bus, null);
  if (!v.ok) throw new Error(v.error);
  id.vehicle = v.id;
  mirpur = { name: "মিরপুর", vehicleId: v.id, morningStart: null, afternoonStart: null, notes: null, stops: stops("ক-থামা", "খ-থামা", "গ-থামা") };
  for (const [key, r] of [["route", mirpur], ["route2", { ...mirpur, name: "উত্তরা", stops: stops("উত্তরা ১") }]] as const) {
    const made = await saveRoute(sdb(), S, r, null);
    if (!made.ok) throw new Error(made.error);
    id[key] = made.id;
  }
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.transportAssignment.deleteMany({ where });
  await db.routeStop.deleteMany({ where });
  await db.transportRoute.deleteMany({ where });
  await db.vehicle.deleteMany({ where });
  await db.certificate.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.schoolCounter.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("who rides (T17.2)", () => {
  it("one route at a time, a stop of that route, a studying student, no more than the seats", async () => {
    const ka = await stopId(id.route, "ক-থামা");
    expect(await add(1, ka)).toEqual({ ok: true, id: expect.any(Number) });
    expect(await add(1, ka)).toEqual({ ok: false, error: "alreadyHere" });
    expect(await add(1, await stopId(id.route2, "উত্তরা ১"), id.route2)).toEqual({ ok: false, error: "already:মিরপুর" });
    expect(await add(2, await stopId(id.route2, "উত্তরা ১"))).toEqual({ ok: false, error: "stopId" }); // another route's stop
    expect(await add(4, ka)).toEqual({ ok: false, error: "notStudying" });
    expect(await assignRider(sdb(), S, id.admin, id.route, { studentCode: "nobody", stopId: ka, startedOn: TODAY })).toEqual({ ok: false, error: "studentCode" });
    expect(await add(2, ka)).toMatchObject({ ok: true });
    expect(await add(3, ka)).toEqual({ ok: false, error: "full:2" });
    const r = await routeRiders(sdb(), id.route);
    expect([r?.riders.map((x) => x.student.studentCode), r?.seats, r?.left]).toEqual([[code(1), code(2)], 2, 0]);
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "TransportAssignment", action: "ASSIGN" } })).toBe(2);
  });

  it("seats can't drop below the riders; a stop someone rides from can't go, an unused one is deleted", async () => {
    expect(await saveVehicle(sdb(), S, { ...bus, seats: 1 }, id.vehicle)).toEqual({ ok: false, error: "seatsBelow:2" });
    expect(await saveRoute(sdb(), S, { ...mirpur, vehicleId: null }, id.route)).toEqual({ ok: false, error: "ridersNeedVehicle:2" });
    expect(await saveRoute(sdb(), S, { ...mirpur, stops: stops("খ-থামা", "গ-থামা") }, id.route)).toEqual({ ok: false, error: "stopInUse:ক-থামা" });
    expect(await saveRoute(sdb(), S, { ...mirpur, stops: stops("ক-থামা", "খ-থামা") }, id.route)).toEqual({ ok: true, id: id.route });
    expect(await db.routeStop.count({ where: { routeId: id.route } })).toBe(2); // গ-থামা was never used: gone
  });

  it("move to another stop and end a ride (logged); the seat is free again; a stop once used is switched off, not deleted", async () => {
    const r = (await routeRiders(sdb(), id.route))!;
    const first = r.riders[0];
    expect(await moveRider(sdb(), S, id.admin, first.id, await stopId(id.route, "খ-থামা"))).toEqual({ ok: true });
    const second = r.riders[1];
    expect(await endRider(sdb(), S, id.admin, second.id, "2026-12-04")).toEqual({ ok: false, error: "endedOn" });
    expect(await endRider(sdb(), S, id.admin, second.id, "2026-12-31")).toEqual({ ok: true });
    expect(await endRider(sdb(), S, id.admin, second.id, "2026-12-31")).toEqual({ ok: false, error: "notFound" });
    expect(await db.auditLog.findFirst({ where: { schoolId: S, entityId: String(first.id), action: "UPDATE" }, select: { after: true } })).toEqual({ after: { stop: "খ-থামা" } });
    expect(await add(3, await stopId(id.route, "খ-থামা"))).toMatchObject({ ok: true });
    // ক-থামা: only an ended ride now — it may go, and stays as a switched-off row
    expect(await saveRoute(sdb(), S, { ...mirpur, stops: stops("খ-থামা") }, id.route)).toEqual({ ok: true, id: id.route });
    expect(await db.routeStop.findFirst({ where: { routeId: id.route, name: "ক-থামা" }, select: { isActive: true } })).toEqual({ isActive: false });
    expect((await routeRiders(sdb(), id.route))!.route.stops.map((s) => s.name)).toEqual(["খ-থামা"]);
    // back on the list: the same row, on again
    expect(await saveRoute(sdb(), S, { ...mirpur, stops: stops("ক-থামা", "খ-থামা") }, id.route)).toMatchObject({ ok: true });
    expect(await db.routeStop.count({ where: { routeId: id.route, isActive: true } })).toBe(2);
  });

  it("a TC ends the student's ride on the day they left, logged with the TC", async () => {
    expect(await issueTc(sdb(), S, id.s1, TcInput.parse({ kind: "DROPOUT", leftOn: TODAY, reason: "অন্য এলাকায় গেছে" }), id.admin, new Date(`${TODAY}T06:00:00Z`))).toEqual({ ok: true });
    const ride = await db.transportAssignment.findFirstOrThrow({ where: { schoolId: S, enrollment: { studentId: id.s1 } }, select: { status: true, endedOn: true, note: true } });
    expect([ride.status, ride.endedOn?.toISOString().slice(0, 10), ride.note]).toEqual(["ENDED", TODAY, "TC"]);
    expect((await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "TC" }, select: { after: true } })).after).toMatchObject({ transportEnded: "মিরপুর" });
  });
});
