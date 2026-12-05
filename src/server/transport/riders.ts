// Who rides (T17.2), always through `sdb`; the caller checks transport.manage. A studying student
// (this year's enrollment) rides one route at a time, from one of its stops, from a day on; never
// more riders on a route than its vehicle's seats. Ending a ride keeps the row with its last day
// (the transport fee stops from the next month, T17.3). Assigning, moving and ending are logged
// with readable values (the route's and the stop's names), because the fee follows them.
import "server-only";
import { dateOnly, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { type AssignInput, endDayError, seatsLeft } from "./transport-schema";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];

const ACTIVE = { status: "ACTIVE" } as const;
const studying = { status: "ACTIVE" as const, session: { isCurrent: true } };

/** Riders now on a route (by stop, then class and roll), and its seats. */
export async function routeRiders(sdb: SchoolDb, routeId: number) {
  const route = await sdb.transportRoute.findFirst({
    where: { id: routeId },
    select: {
      id: true, name: true, isActive: true, vehicle: { select: { number: true, seats: true } },
      stops: { where: { isActive: true }, orderBy: { position: "asc" }, select: { id: true, name: true, morningTime: true, afternoonTime: true } },
    },
  });
  if (!route) return null;
  const rows = await sdb.transportAssignment.findMany({
    where: { routeId, ...ACTIVE },
    select: {
      id: true, startedOn: true, stopId: true, stop: { select: { name: true, position: true } },
      enrollment: { select: { roll: true, class: { select: { nameBn: true, nameEn: true, order: true } }, section: { select: { name: true } }, student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true } } } },
    },
  });
  const riders = rows
    .map((r) => ({ id: r.id, startedOn: ymdOf(r.startedOn), stopId: r.stopId, stop: r.stop.name, position: r.stop.position, ...r.enrollment }))
    .sort((a, b) => a.position - b.position || a.class.order - b.class.order || a.section.name.localeCompare(b.section.name) || a.roll - b.roll);
  const seats = route.vehicle?.seats ?? null;
  return { route, riders, seats, left: seatsLeft(seats, riders.length) };
}

/** How many ride each route now (for the routes list). */
export async function ridersCount(sdb: SchoolDb) {
  const g = await sdb.transportAssignment.groupBy({ by: ["routeId"], where: ACTIVE, _count: { _all: true } });
  return new Map(g.map((x) => [x.routeId, x._count._all]));
}

/** A student's ride now, if any (the student's page, the portal). */
export const activeRide = (sdb: SchoolDb | Tx, enrollmentId: number) =>
  sdb.transportAssignment.findFirst({ where: { enrollmentId, ...ACTIVE }, select: { id: true, routeId: true, stopId: true, startedOn: true, route: { select: { name: true } }, stop: { select: { name: true } } } });

/** Add a rider: refusals say why ("already:<route>", "full:<seats>", …). */
export async function assignRider(sdb: SchoolDb, schoolId: number, actorId: number, routeId: number, a: AssignInput): Promise<Result<{ id: number }>> {
  const route = await sdb.transportRoute.findFirst({ where: { id: routeId }, select: { id: true, name: true, isActive: true, vehicle: { select: { seats: true, isActive: true } } } });
  if (!route) return { ok: false, error: "notFound" };
  if (!route.isActive) return { ok: false, error: "routeOff" };
  if (!route.vehicle) return { ok: false, error: "noVehicle" };
  const stop = await sdb.routeStop.findFirst({ where: { id: a.stopId, routeId, isActive: true }, select: { id: true, name: true } });
  if (!stop) return { ok: false, error: "stopId" };
  const student = await sdb.student.findFirst({
    where: { studentCode: a.studentCode },
    select: { status: true, nameEn: true, studentCode: true, enrollments: { where: studying, take: 1, select: { id: true } } },
  });
  if (!student) return { ok: false, error: "studentCode" };
  const e = student.enrollments[0];
  if (student.status !== "ACTIVE" || !e) return { ok: false, error: "notStudying" };
  const seats = route.vehicle.seats;

  return sdb.$transaction(async (tx) => {
    const now = await activeRide(tx, e.id);
    if (now) return { ok: false as const, error: now.routeId === routeId ? "alreadyHere" : `already:${now.route.name}` };
    const riders = await tx.transportAssignment.count({ where: { routeId, ...ACTIVE } });
    if (seatsLeft(seats, riders) <= 0) return { ok: false as const, error: `full:${seats}` };
    const made = await tx.transportAssignment.create({ data: { schoolId, enrollmentId: e.id, routeId, stopId: stop.id, startedOn: dateOnly(a.startedOn), createdById: actorId }, select: { id: true } });
    await audit(tx, { schoolId, userId: actorId, action: "ASSIGN", entity: "TransportAssignment", entityId: made.id, after: { student: student.studentCode, route: route.name, stop: stop.name, from: a.startedOn } });
    return { ok: true as const, id: made.id };
  });
}

/** Move a rider to another stop of the same route. */
export async function moveRider(sdb: SchoolDb, schoolId: number, actorId: number, assignmentId: number, stopId: number): Promise<Result> {
  const a = await sdb.transportAssignment.findFirst({ where: { id: assignmentId, ...ACTIVE }, select: { id: true, routeId: true, stop: { select: { name: true } } } });
  if (!a) return { ok: false, error: "notFound" };
  const stop = await sdb.routeStop.findFirst({ where: { id: stopId, routeId: a.routeId, isActive: true }, select: { id: true, name: true } });
  if (!stop) return { ok: false, error: "stopId" };
  await sdb.$transaction(async (tx) => {
    await tx.transportAssignment.update({ where: { id: a.id }, data: { stopId: stop.id } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "TransportAssignment", entityId: a.id, before: { stop: a.stop.name }, after: { stop: stop.name } });
  });
  return { ok: true };
}

/** End a ride on a day (the last day it is used). */
export async function endRider(sdb: SchoolDb, schoolId: number, actorId: number, assignmentId: number, endedOn: string): Promise<Result> {
  const a = await sdb.transportAssignment.findFirst({ where: { id: assignmentId, ...ACTIVE }, select: { id: true, startedOn: true, route: { select: { name: true } } } });
  if (!a) return { ok: false, error: "notFound" };
  const bad = endDayError(endedOn, ymdOf(a.startedOn));
  if (bad) return { ok: false, error: bad };
  await sdb.$transaction(async (tx) => {
    const took = await tx.transportAssignment.updateMany({ where: { id: a.id, ...ACTIVE }, data: { status: "ENDED", endedOn: dateOnly(endedOn), endedById: actorId } });
    if (took.count === 1) await audit(tx, { schoolId, userId: actorId, action: "END", entity: "TransportAssignment", entityId: a.id, before: { status: "ACTIVE" }, after: { status: "ENDED", route: a.route.name, until: endedOn } });
  });
  return { ok: true };
}

/** Inside a TC's transaction: the student's ride ends on the day they left. Returns the route's name (for the log). */
export async function endRideForTc(tx: Tx, studentId: number, leftOn: string, actorId: number): Promise<string | null> {
  const a = await tx.transportAssignment.findFirst({ where: { enrollment: { studentId }, ...ACTIVE }, select: { id: true, startedOn: true, route: { select: { name: true } } } });
  if (!a) return null;
  const last = leftOn < ymdOf(a.startedOn) ? ymdOf(a.startedOn) : leftOn;
  await tx.transportAssignment.update({ where: { id: a.id }, data: { status: "ENDED", endedOn: dateOnly(last), endedById: actorId, note: "TC" } });
  return a.route.name;
}
