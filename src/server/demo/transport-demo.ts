// Development only (T17.5): made-up school transport for a test school, so the transport pages,
// the fee page, the portal and the dashboard's papers card have something to show. Through the
// real rules (saveVehicle, saveRoute, saveRouteFees, assignRider, sendRouteNotice): three vehicles
// (one's tax token ends in 15 days, one's fitness ended 5 days ago), three routes with stops,
// times and fees (one stop dearer, by distance), the first studying students on them (never past
// the seats), and one message to a route. Running it again adds nothing: vehicles by number,
// routes by name, riders and the message only when the school has none yet.
import { addDays } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { sendRouteNotice } from "@/server/transport/notices";
import { assignRider } from "@/server/transport/riders";
import { saveRoute, saveVehicle } from "@/server/transport/transport";
import { saveRouteFees } from "@/server/transport/fees";
import type { VehicleInput } from "@/server/transport/transport-schema";

type Stop = [name: string, morning: string, afternoon: string];
const ROUTES: { name: string; vehicle: number; morning: string; afternoon: string; fee: string; dearStop?: [string, string]; take: number; stops: Stop[] }[] = [
  { name: "মিরপুর রুট", vehicle: 0, morning: "06:40", afternoon: "13:30", fee: "1200.00", dearStop: ["মিরপুর ১২", "1500.00"], take: 15, stops: [["মিরপুর ১২", "06:45", "14:20"], ["মিরপুর ১০", "06:55", "14:10"], ["কাজীপাড়া", "07:05", "14:00"], ["শেওড়াপাড়া", "07:12", "13:52"], ["আগারগাঁও", "07:20", "13:45"]] },
  { name: "উত্তরা রুট", vehicle: 1, morning: "06:30", afternoon: "13:30", fee: "1500.00", take: 10, stops: [["উত্তরা সেক্টর ১০", "06:35", "14:30"], ["উত্তরা সেক্টর ৪", "06:45", "14:20"], ["বিমানবন্দর", "06:55", "14:05"], ["খিলক্ষেত", "07:05", "13:55"]] },
  { name: "ধানমন্ডি রুট", vehicle: 2, morning: "07:00", afternoon: "13:30", fee: "1000.00", take: 8, stops: [["ধানমন্ডি ২৭", "07:05", "13:55"], ["কলাবাগান", "07:12", "13:48"], ["সায়েন্স ল্যাব", "07:18", "13:42"]] },
];

export async function fillTransportDemo(schoolId: number, today: string) {
  const sdb = forSchool(schoolId);
  const admin = await sdb.user.findFirst({ where: { isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("The school has no admin login.");
  const out = { vehicles: 0, routes: 0, riders: 0, notices: 0 };
  const base = { helperName: null, helperPhone: null, notes: null };
  const vehicles: VehicleInput[] = [
    { ...base, number: "ঢাকা মেট্রো-জ ১১-২২৩৩", kind: "BUS", seats: 40, driverName: "আব্দুল করিম", driverPhone: "01711400101", helperName: "রফিক", helperPhone: "01711400102", fitnessUntil: addDays(today, 200), taxTokenUntil: addDays(today, 15), routePermitUntil: addDays(today, 300), insuranceUntil: addDays(today, 100) },
    { ...base, number: "ঢাকা মেট্রো-চ ৫১-৪৪৫৫", kind: "MINIBUS", seats: 28, driverName: "মোস্তফা কামাল", driverPhone: "01711400201", fitnessUntil: addDays(today, -5), taxTokenUntil: addDays(today, 120), routePermitUntil: addDays(today, 220), insuranceUntil: addDays(today, 90) },
    { ...base, number: "ঢাকা মেট্রো-ছ ১৩-৭৮৯০", kind: "MICROBUS", seats: 12, driverName: "জসিম উদ্দিন", driverPhone: "01711400301", fitnessUntil: addDays(today, 250), taxTokenUntil: addDays(today, 180), routePermitUntil: addDays(today, 260), insuranceUntil: addDays(today, 150) },
  ];
  const vehicleIds: number[] = [];
  for (const v of vehicles) {
    const had = await sdb.vehicle.findFirst({ where: { number: v.number }, select: { id: true } });
    if (had) {
      vehicleIds.push(had.id);
      continue;
    }
    const r = await saveVehicle(sdb, schoolId, v, null);
    if (!r.ok) throw new Error(`${v.number}: ${r.error}`);
    vehicleIds.push(r.id);
    out.vehicles++;
  }

  const routeIds: number[] = [];
  for (const r of ROUTES) {
    const had = await sdb.transportRoute.findFirst({ where: { name: r.name }, select: { id: true } });
    if (had) {
      routeIds.push(had.id);
      continue;
    }
    const made = await saveRoute(sdb, schoolId, { name: r.name, vehicleId: vehicleIds[r.vehicle], morningStart: r.morning, afternoonStart: r.afternoon, notes: null, stops: r.stops.map(([name, m, a]) => ({ name, morningTime: m, afternoonTime: a })) }, null);
    if (!made.ok) throw new Error(`${r.name}: ${made.error}`);
    const stops = await sdb.routeStop.findMany({ where: { routeId: made.id }, select: { id: true, name: true } });
    const dear = r.dearStop ? stops.find((s) => s.name === r.dearStop![0]) : null;
    await saveRouteFees(sdb, schoolId, admin.id, made.id, r.fee, new Map(dear ? [[dear.id, r.dearStop![1]]] : []));
    routeIds.push(made.id);
    out.routes++;
  }

  // the riders: only once
  if (await sdb.transportAssignment.count()) return out;
  const students = await sdb.enrollment.findMany({
    where: { status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE" } },
    orderBy: [{ class: { order: "asc" } }, { section: { name: "asc" } }, { roll: "asc" }],
    take: ROUTES.reduce((s, r) => s + r.take, 0),
    select: { student: { select: { studentCode: true } }, session: { select: { startDate: true } } },
  });
  let next = 0;
  for (const [i, r] of ROUTES.entries()) {
    const stops = await sdb.routeStop.findMany({ where: { routeId: routeIds[i], isActive: true }, orderBy: { position: "asc" }, select: { id: true } });
    for (let k = 0; k < r.take && next < students.length; k++, next++) {
      const s = students[next];
      const start = addDays(today, -45);
      const sessionStart = s.session.startDate.toISOString().slice(0, 10);
      const a = await assignRider(sdb, schoolId, admin.id, routeIds[i], { studentCode: s.student.studentCode, stopId: stops[k % stops.length].id, startedOn: start > sessionStart ? start : sessionStart });
      if (a.ok) out.riders++;
    }
  }
  if (out.riders > 0 && !(await sdb.transportNotice.count())) {
    const n = await sendRouteNotice(sdb, schoolId, { id: admin.id, roles: ["ADMIN"] }, routeIds[0], { body: "আগামী বৃহস্পতিবার বার্ষিক ক্রীড়া প্রতিযোগিতার জন্য বিকেলের বাস এক ঘণ্টা পরে ছাড়বে।", stopId: null, sms: false });
    if (n.ok) out.notices++;
  }
  return out;
}
