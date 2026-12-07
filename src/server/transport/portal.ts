// The portal's transport page (T17.4): the chosen child's ride this year — the route, their stop
// and its times, every stop in order, the vehicle, the driver's and helper's names and phones —
// and the route's recent messages (for the whole route or the child's stop). Read only; the caller
// is requirePortal (a child of this login).
import "server-only";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { routeNotices } from "./notices";

export async function familyRide(sdb: SchoolDb, enrollmentId: number) {
  const a = await sdb.transportAssignment.findFirst({
    where: { enrollmentId, status: "ACTIVE" },
    select: {
      startedOn: true, stopId: true,
      route: {
        select: {
          id: true, name: true, morningStart: true, afternoonStart: true,
          vehicle: { select: { number: true, kind: true, driverName: true, driverPhone: true, helperName: true, helperPhone: true } },
          stops: { where: { isActive: true }, orderBy: { position: "asc" }, select: { id: true, name: true, morningTime: true, afternoonTime: true } },
        },
      },
    },
  });
  if (!a) return null;
  const notices = await routeNotices(sdb, a.route.id, { stopId: a.stopId, take: 10 });
  return { startedOn: ymdOf(a.startedOn), stopId: a.stopId, route: a.route, notices };
}
