// Transport (T17.1): vehicles and routes with their stops, always through `sdb`; the caller checks
// transport.manage. Nothing is deleted: a vehicle or a route is switched off (isActive). A route's
// stops are saved as a list: a stop keeps its row (and id) by its name, new names are added,
// names no longer on the list go (T17.2: refused while someone rides from it; one riders once used
// is switched off, not deleted). Seats can't drop below the riders a vehicle already carries.
import "server-only";
import { dateOnly, ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { type RouteInput, VEHICLE_PAPERS, type VehicleInput } from "./transport-schema";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const day = (d: Date | null) => (d ? ymdOf(d) : null);
const papersData = (v: VehicleInput) => Object.fromEntries(VEHICLE_PAPERS.map((k) => [k, v[k] ? dateOnly(v[k]!) : null]));

export async function listVehicles(sdb: SchoolDb) {
  const rows = await sdb.vehicle.findMany({
    orderBy: [{ isActive: "desc" }, { number: "asc" }],
    select: { id: true, number: true, kind: true, seats: true, driverName: true, driverPhone: true, isActive: true, fitnessUntil: true, taxTokenUntil: true, routePermitUntil: true, insuranceUntil: true, routes: { where: { isActive: true }, select: { name: true } } },
  });
  return rows.map((v) => ({ ...v, fitnessUntil: day(v.fitnessUntil), taxTokenUntil: day(v.taxTokenUntil), routePermitUntil: day(v.routePermitUntil), insuranceUntil: day(v.insuranceUntil) }));
}

export async function getVehicle(sdb: SchoolDb, id: number) {
  const v = await sdb.vehicle.findFirst({ where: { id } });
  return v ? { ...v, fitnessUntil: day(v.fitnessUntil), taxTokenUntil: day(v.taxTokenUntil), routePermitUntil: day(v.routePermitUntil), insuranceUntil: day(v.insuranceUntil) } : null;
}

/** A new vehicle, or changes to one (`id`). The number once per school. */
export async function saveVehicle(sdb: SchoolDb, schoolId: number, v: VehicleInput, id: number | null, isActive = true): Promise<Result<{ id: number }>> {
  const clash = await sdb.vehicle.findFirst({ where: { number: v.number, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (clash) return { ok: false, error: "numberTaken" };
  if (id) {
    // T17.2: no route of this vehicle may carry more riders than the new seats
    const most = await busiestRoute(sdb, { vehicleId: id });
    if (most > v.seats) return { ok: false, error: `seatsBelow:${most}` };
  }
  const data = { ...v, ...papersData(v) };
  if (id) {
    const found = await sdb.vehicle.findFirst({ where: { id }, select: { id: true } });
    if (!found) return { ok: false, error: "notFound" };
    await sdb.vehicle.update({ where: { id }, data: { ...data, isActive } });
    return { ok: true, id };
  }
  const made = await sdb.vehicle.create({ data: { ...data, schoolId }, select: { id: true } });
  return { ok: true, id: made.id };
}

/** The most riders now on one route (of a vehicle, or one route). */
async function busiestRoute(sdb: SchoolDb, where: { vehicleId: number } | { routeId: number }) {
  const g = await sdb.transportAssignment.groupBy({ by: ["routeId"], where: { status: "ACTIVE", ...("routeId" in where ? { routeId: where.routeId } : { route: { vehicleId: where.vehicleId } }) }, _count: { _all: true } });
  return Math.max(0, ...g.map((x) => x._count._all));
}

export async function listRoutes(sdb: SchoolDb) {
  return sdb.transportRoute.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: {
      id: true, name: true, morningStart: true, afternoonStart: true, isActive: true,
      vehicle: { select: { id: true, number: true, seats: true, isActive: true } },
      stops: { where: { isActive: true }, orderBy: { position: "asc" }, select: { name: true } },
    },
  });
}

export async function getRoute(sdb: SchoolDb, id: number) {
  return sdb.transportRoute.findFirst({
    where: { id },
    select: {
      id: true, name: true, vehicleId: true, morningStart: true, afternoonStart: true, notes: true, isActive: true,
      stops: { where: { isActive: true }, orderBy: { position: "asc" }, select: { id: true, name: true, morningTime: true, afternoonTime: true } },
    },
  });
}

/** Vehicles a route may use: the active ones, and the one it has now (even if switched off). */
export const vehicleChoices = (sdb: SchoolDb, current: number | null = null) =>
  sdb.vehicle.findMany({ where: { OR: [{ isActive: true }, ...(current ? [{ id: current }] : [])] }, orderBy: { number: "asc" }, select: { id: true, number: true, seats: true } });

/** A new route, or changes to one (`id`), with its stops in order. The name once per school. */
export async function saveRoute(sdb: SchoolDb, schoolId: number, r: RouteInput, id: number | null, isActive = true): Promise<Result<{ id: number }>> {
  const clash = await sdb.transportRoute.findFirst({ where: { name: r.name, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (clash) return { ok: false, error: "nameTaken" };
  // the vehicle through sdb: another school's id isn't found
  const vehicle = r.vehicleId ? await sdb.vehicle.findFirst({ where: { id: r.vehicleId }, select: { seats: true } }) : null;
  if (r.vehicleId && !vehicle) return { ok: false, error: "vehicleId" };
  if (id && !(await sdb.transportRoute.findFirst({ where: { id }, select: { id: true } }))) return { ok: false, error: "notFound" };
  if (id) {
    // T17.2: riders need seats, and a stop someone rides from can't go
    const riders = await busiestRoute(sdb, { routeId: id });
    if (riders > 0 && !vehicle) return { ok: false, error: `ridersNeedVehicle:${riders}` };
    if (vehicle && riders > vehicle.seats) return { ok: false, error: `seatsBelow:${riders}` };
    const names = new Set(r.stops.map((s) => s.name.toLocaleLowerCase()));
    const inUse = await sdb.routeStop.findFirst({ where: { routeId: id, isActive: true, riders: { some: { status: "ACTIVE" } } , NOT: { name: { in: [...r.stops.map((s) => s.name)] } } }, select: { name: true } });
    if (inUse && !names.has(inUse.name.toLocaleLowerCase())) return { ok: false, error: `stopInUse:${inUse.name}` };
  }
  const fields = { name: r.name, vehicleId: r.vehicleId, morningStart: r.morningStart, afternoonStart: r.afternoonStart, notes: r.notes };

  return sdb.$transaction(async (tx) => {
    const routeId = id
      ? (await tx.transportRoute.update({ where: { id }, data: { ...fields, isActive }, select: { id: true } })).id
      : (await tx.transportRoute.create({ data: { ...fields, schoolId }, select: { id: true } })).id;
    const old = await tx.routeStop.findMany({ where: { routeId }, select: { id: true, name: true, _count: { select: { riders: true } } } });
    const byName = new Map(old.map((s) => [s.name.toLocaleLowerCase(), s.id]));
    const kept = new Set<number>();
    for (const [i, s] of r.stops.entries()) {
      const data = { position: i + 1, name: s.name, morningTime: s.morningTime, afternoonTime: s.afternoonTime, isActive: true };
      const was = byName.get(s.name.toLocaleLowerCase());
      if (was) {
        kept.add(was);
        await tx.routeStop.update({ where: { id: was }, data });
      } else await tx.routeStop.create({ data: { ...data, schoolId, routeId } });
    }
    const gone = old.filter((s) => !kept.has(s.id));
    const used = gone.filter((s) => s._count.riders > 0).map((s) => s.id); // riders once came from here: switched off
    const never = gone.filter((s) => s._count.riders === 0).map((s) => s.id);
    if (used.length) await tx.routeStop.updateMany({ where: { id: { in: used } }, data: { isActive: false, position: 0 } });
    if (never.length) await tx.routeStop.deleteMany({ where: { id: { in: never } } });
    return { ok: true as const, id: routeId };
  });
}
