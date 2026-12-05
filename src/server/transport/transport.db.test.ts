// npm run test:db — transport (T17.1): vehicles (the number once per school), routes with their
// stops (a stop keeps its row by its name), another school's vehicle refused.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { getRoute, listRoutes, saveRoute, saveVehicle, vehicleChoices } from "./transport";
import type { VehicleInput } from "./transport-schema";

const run = Date.now().toString(36);
let S: number;
let other: number;
const sdb = () => forSchool(S);
const bus = (o: Partial<VehicleInput> = {}): VehicleInput => ({
  number: "ঢাকা মেট্রো-জ ১১-২২৩৩", kind: "BUS", seats: 40, driverName: "রহিম", driverPhone: "01711000111", helperName: null, helperPhone: null,
  fitnessUntil: "2027-03-31", taxTokenUntil: null, routePermitUntil: null, insuranceUntil: null, notes: null, ...o,
});
const stops = (...names: string[]) => names.map((name, i) => ({ name, morningTime: `07:${String(i * 10).padStart(2, "0")}`, afternoonTime: null }));

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `tr-${run}`, nameBn: "যাতায়াত স্কুল", nameEn: "Transport School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `tr2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
});

afterAll(async () => {
  for (const s of [S, other]) {
    const where = { schoolId: s };
    await db.routeStop.deleteMany({ where });
    await db.transportRoute.deleteMany({ where });
    await db.vehicle.deleteMany({ where });
    await db.school.delete({ where: { id: s } });
  }
});

describe("transport (T17.1)", () => {
  it("vehicles: saved with their papers; the number once per school (another school may use it)", async () => {
    const a = await saveVehicle(sdb(), S, bus(), null);
    expect(a).toEqual({ ok: true, id: expect.any(Number) });
    expect(await saveVehicle(sdb(), S, bus({ seats: 30 }), null)).toEqual({ ok: false, error: "numberTaken" });
    expect(await saveVehicle(forSchool(other), other, bus(), null)).toMatchObject({ ok: true });
    const v = await db.vehicle.findFirstOrThrow({ where: { schoolId: S } });
    expect([v.seats, v.fitnessUntil?.toISOString().slice(0, 10), v.driverPhone]).toEqual([40, "2027-03-31", "01711000111"]);
    // switched off: no longer offered for a new route, still for its own
    if (!a.ok) throw new Error();
    expect(await saveVehicle(sdb(), S, bus(), a.id, false)).toEqual({ ok: true, id: a.id });
    expect(await vehicleChoices(sdb())).toEqual([]);
    expect((await vehicleChoices(sdb(), a.id)).map((x) => x.id)).toEqual([a.id]);
    expect(await saveVehicle(forSchool(other), other, bus({ number: "X-1" }), a.id)).toEqual({ ok: false, error: "notFound" });
  });

  it("routes: stops in order; editing keeps a stop by name, adds and removes; the name once; another school's vehicle refused", async () => {
    const v = await db.vehicle.findFirstOrThrow({ where: { schoolId: S }, select: { id: true } });
    const theirs = await db.vehicle.findFirstOrThrow({ where: { schoolId: other }, select: { id: true } });
    const input = { name: "মিরপুর রুট", vehicleId: v.id, morningStart: "06:45", afternoonStart: "13:30", notes: null, stops: stops("মিরপুর ১০", "কাজীপাড়া", "শেওড়াপাড়া") };
    const r = await saveRoute(sdb(), S, input, null);
    if (!r.ok) throw new Error(r.error);
    const before = (await getRoute(sdb(), r.id))!.stops;
    expect(before.map((s) => s.name)).toEqual(["মিরপুর ১০", "কাজীপাড়া", "শেওড়াপাড়া"]);

    expect(await saveRoute(sdb(), S, { ...input, stops: stops("শেওড়াপাড়া", "আগারগাঁও", "মিরপুর ১০") }, r.id)).toEqual({ ok: true, id: r.id });
    const after = (await getRoute(sdb(), r.id))!.stops;
    expect(after.map((s) => s.name)).toEqual(["শেওড়াপাড়া", "আগারগাঁও", "মিরপুর ১০"]);
    expect(after[0].id).toBe(before[2].id); // same stop, moved
    expect(after[2].id).toBe(before[0].id);
    expect(await db.routeStop.count({ where: { routeId: r.id } })).toBe(3); // কাজীপাড়া gone

    expect(await saveRoute(sdb(), S, { ...input, stops: [] }, null)).toEqual({ ok: false, error: "nameTaken" });
    expect(await saveRoute(sdb(), S, { ...input, name: "অন্য রুট", vehicleId: theirs.id }, null)).toEqual({ ok: false, error: "vehicleId" });
    expect(await saveRoute(forSchool(other), other, { ...input, vehicleId: null }, r.id)).toEqual({ ok: false, error: "notFound" });
    expect((await listRoutes(sdb())).map((x) => [x.name, x.vehicle?.id, x.stops.length])).toEqual([["মিরপুর রুট", v.id, 3]]);
  });
});
