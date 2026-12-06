// npm run test:db — the transport demo (T17.5) through the real rules, once only; the papers'
// warning (dashboard) and the daily bell for those who run transport, once per paper and state.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { papersDue, runTransportPaperNotices } from "@/server/transport/papers";
import { fillTransportDemo } from "./transport-demo";

const run = Date.now().toString(36);
const TODAY = "2026-06-15";
let S: number;
let admin: number;

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `td-${run}`, nameBn: "বাস ডেমো", nameEn: "Bus Demo", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `td-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  const session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "চতুর্থ", nameEn: "Four", level: "PRIMARY", order: 4 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: cls, name: "ক" } })).id;
  for (let n = 1; n <= 18; n++) {
    const s = await db.student.create({ data: { schoolId: S, studentCode: `td-${run}-${n}`, nameBn: `শিশু ${n}`, nameEn: `C${n}`, dateOfBirth: new Date("2017-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
    await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: session, classId: cls, sectionId: sec, roll: n } });
  }
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.notification.deleteMany({ where });
  await db.transportNotice.deleteMany({ where });
  await db.transportAssignment.deleteMany({ where });
  await db.routeStop.deleteMany({ where });
  await db.transportRoute.deleteMany({ where });
  await db.vehicle.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("the transport demo and the papers' warning (T17.5)", () => {
  it("vehicles, routes with stops and fees, riders up to the seats, a message; once only", async () => {
    expect(await fillTransportDemo(S, TODAY)).toEqual({ vehicles: 3, routes: 3, riders: 18, notices: 1 }); // 15 on the first route, 3 on the second
    const per = await db.transportAssignment.groupBy({ by: ["routeId"], where: { schoolId: S }, _count: { _all: true } });
    expect(per.map((p) => p._count._all).sort((a, b) => b - a)).toEqual([15, 3]);
    const dear = await db.routeStop.findFirstOrThrow({ where: { schoolId: S, name: "মিরপুর ১২" }, select: { monthlyFee: true, route: { select: { monthlyFee: true } } } });
    expect([dear.route.monthlyFee?.toFixed(2), dear.monthlyFee?.toFixed(2)]).toEqual(["1200.00", "1500.00"]);
    expect(await fillTransportDemo(S, TODAY)).toEqual({ vehicles: 0, routes: 0, riders: 0, notices: 0 });
  }, 120_000);

  it("papers: one ending in 15 days, one ended; the bell once per paper and state", async () => {
    const due = await papersDue(forSchool(S), TODAY);
    expect(due.map((d) => [d.paper, d.state, d.days])).toEqual([["fitnessUntil", "expired", -5], ["taxTokenUntil", "soon", 15]]);
    expect(await runTransportPaperNotices(TODAY, new Date(`${TODAY}T03:00:00Z`), [S])).toEqual({ schools: [{ school: `td-${run}`, papers: 2, told: 2 }] });
    expect(await runTransportPaperNotices(TODAY, new Date(`${TODAY}T03:00:00Z`), [S])).toMatchObject({ schools: [{ told: 0 }] });
    const bell = await db.notification.findMany({ where: { schoolId: S, kind: "transport.papers" }, orderBy: { id: "asc" }, select: { userId: true, params: true } });
    expect(bell.map((b) => [b.userId, (b.params as { paper: string }).paper])).toEqual([[admin, "fitnessUntil"], [admin, "taxTokenUntil"]]);
    // the tax token ends: told again
    expect(await runTransportPaperNotices("2026-07-01", new Date("2026-07-01T03:00:00Z"), [S])).toMatchObject({ schools: [{ told: 1 }] });
  });
});
