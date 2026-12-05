// npm run test:db — the transport fee (T17.3): a route's fee and a stop's own (logged by name);
// one invoice a month per rider from the start month to the end month, the student's discount,
// rides without a fee counted, never twice; the class-amount billing leaves this fee alone.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { previewInvoices } from "@/server/fees/invoices";
import { billTransport, previewTransport, saveRouteFees } from "./fees";

const run = Date.now().toString(36);
const TODAY = "2026-06-05";
let S: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `tf-${run}`, nameBn: "ফি স্কুল", nameEn: "Fee School", levels: [] } })).id;
  id.admin = (await db.user.create({ data: { schoolId: S, email: `tf-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 9 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: id.cls, name: "ক" } })).id;
  for (const n of [1, 2, 3]) {
    const s = await db.student.create({ data: { schoolId: S, studentCode: `tf-${run}-${n}`, nameBn: `ছাত্র ${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
    id[`e${n}`] = (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: id.cls, sectionId: sec, roll: n } })).id;
  }
  // s2: half off every fee
  await db.studentDiscount.create({ data: { schoolId: S, enrollmentId: id.e2, feeTypeId: null, type: "PERCENT", value: "50", reason: "ভাইবোন", approvedById: id.admin } });
  const v = (await db.vehicle.create({ data: { schoolId: S, number: `B-${run}`, seats: 40 } })).id;
  id.route = (await db.transportRoute.create({ data: { schoolId: S, name: "মিরপুর", vehicleId: v, monthlyFee: "800" } })).id;
  id.noFee = (await db.transportRoute.create({ data: { schoolId: S, name: "উত্তরা", vehicleId: v } })).id;
  id.a = (await db.routeStop.create({ data: { schoolId: S, routeId: id.route, position: 1, name: "ক-থামা" } })).id;
  id.b = (await db.routeStop.create({ data: { schoolId: S, routeId: id.route, position: 2, name: "খ-থামা", monthlyFee: "1000" } })).id;
  id.u = (await db.routeStop.create({ data: { schoolId: S, routeId: id.noFee, position: 1, name: "উ-থামা" } })).id;
  const ride = (enrollmentId: number, routeId: number, stopId: number, startedOn: string, endedOn: string | null = null) =>
    db.transportAssignment.create({ data: { schoolId: S, enrollmentId, routeId, stopId, startedOn: new Date(startedOn), endedOn: endedOn ? new Date(endedOn) : null, status: endedOn ? "ENDED" : "ACTIVE", createdById: id.admin } });
  await ride(id.e1, id.route, id.a, "2026-03-15");
  await ride(id.e2, id.route, id.b, "2026-04-01", "2026-05-10");
  await ride(id.e3, id.noFee, id.u, "2026-05-01");
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.invoiceLine.deleteMany({ where: { invoice: where } });
  await db.invoice.deleteMany({ where });
  await db.studentDiscount.deleteMany({ where });
  await db.feeType.deleteMany({ where });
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

describe("the transport fee (T17.3)", () => {
  it("preview: the months each ride covers, the stop's fee over the route's, the discount, rides without a fee", async () => {
    // s1: Mar–Jun at 800 (3200); s2: Apr–May at the stop's 1000, half off (1000); s3: no fee
    expect(await previewTransport(sdb(), TODAY)).toEqual({ count: 6, total: "4200.00", noFee: 1, already: 0, off: false });
    expect(await db.feeType.count({ where: { schoolId: S } })).toBe(0); // nothing made by a preview
  });

  it("billing makes the fee type and the invoices once; the class-amount billing refuses this fee", async () => {
    expect(await billTransport(sdb(), S, id.admin, TODAY)).toEqual({ made: 6, total: "4200.00" });
    const type = await db.feeType.findFirstOrThrow({ where: { schoolId: S }, select: { id: true, nameEn: true, frequency: true } });
    expect([type.nameEn, type.frequency]).toEqual(["Transport Fee", "MONTHLY"]);
    const s2 = await db.invoice.findMany({ where: { enrollmentId: id.e2 }, orderBy: { periodMonth: "asc" }, select: { periodMonth: true, title: true, totalAmount: true, lines: { select: { description: true } } } });
    expect(s2.map((i) => [i.periodMonth, i.title, i.totalAmount.toFixed(2)])).toEqual([[4, "যাতায়াত ফি - এপ্রিল ২০২৬", "500.00"], [5, "যাতায়াত ফি - মে ২০২৬", "500.00"]]);
    expect(s2[0].lines.map((l) => l.description)).toEqual(["যাতায়াত ফি - এপ্রিল ২০২৬ (মিরপুর, খ-থামা)", "ছাড় 50%: ভাইবোন"]);
    expect(await billTransport(sdb(), S, id.admin, TODAY)).toEqual({ made: 0, total: "0.00" });
    expect(await previewTransport(sdb(), TODAY)).toMatchObject({ count: 0, already: 6 });
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "Invoice", action: "GENERATE" } })).toBe(1);
    expect(await previewInvoices(sdb(), { sessionId: id.session, feeTypeId: type.id, classIds: [id.cls], period: { kind: "MONTHLY", from: "2026-01", to: "2026-06" } }, TODAY)).toEqual({ ok: false, error: "feeType" });
  });

  it("fees: the route's and a stop's own, logged by name; the next month's bill uses them", async () => {
    expect(await saveRouteFees(sdb(), S, id.admin, id.route, "900.00", new Map([[id.a, null], [id.b, "1100.00"]]))).toEqual({ ok: true });
    expect(await saveRouteFees(sdb(), S, id.admin, id.route, "900.00", new Map([[id.u, "1.00"]]))).toEqual({ ok: false, error: "notFound" }); // another route's stop
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "TransportFee" }, select: { entityId: true, before: true, after: true } });
    expect(log).toEqual({ entityId: "মিরপুর", before: { route: "800.00", stops: "ক-থামা: —, খ-থামা: 1000.00" }, after: { route: "900.00", stops: "ক-থামা: —, খ-থামা: 1100.00" } });
    expect(await billTransport(sdb(), S, id.admin, "2026-07-01")).toEqual({ made: 1, total: "900.00" }); // s1's July
  });
});
