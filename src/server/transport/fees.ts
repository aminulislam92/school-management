// The transport fee (T17.3), always through `sdb`. Fees a month are set on a route and, by
// distance, on a stop (fee.setup — money is the admin's — and logged). Billing makes one invoice a
// month per rider under the fee type "Transport Fee" (made the first time it is needed), from the
// month the ride started to the month it ended, up to this month; never twice. It runs in the 1st-of-
// the-month job (src/server/fees/invoices.ts) for schools with the transport module, and from the
// fee page. Rules: src/server/services/transport-fee.ts.
import "server-only";
import { Prisma } from "@prisma/client";
import { ymdOf } from "@/lib/dates";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { writeInvoices } from "@/server/fees/invoice-write";
import { notifyNewInvoices } from "@/server/notifications/portal-events";
import { invoiceKey } from "@/server/services/fees";
import { planTransportInvoices, plannedTotal, type Ride, TRANSPORT_FEE_TYPE } from "@/server/services/transport-fee";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const money = (d: Prisma.Decimal | null) => (d === null ? null : amountText(d));

/** The routes with their fees (and their stops'), for the fee page. */
export async function routeFees(sdb: SchoolDb) {
  const routes = await sdb.transportRoute.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, monthlyFee: true, stops: { where: { isActive: true }, orderBy: { position: "asc" }, select: { id: true, name: true, monthlyFee: true } }, _count: { select: { riders: { where: { status: "ACTIVE" } } } } },
  });
  return routes.map((r) => ({ id: r.id, name: r.name, fee: money(r.monthlyFee), riders: r._count.riders, stops: r.stops.map((s) => ({ id: s.id, name: s.name, fee: money(s.monthlyFee) })) }));
}

/** A route's fee and its stops' own fees (null: none / the route's). Logged by name. */
export async function saveRouteFees(sdb: SchoolDb, schoolId: number, actorId: number, routeId: number, fee: string | null, stopFees: ReadonlyMap<number, string | null>): Promise<Result> {
  const found = await sdb.transportRoute.findFirst({ where: { id: routeId }, select: { id: true, name: true, monthlyFee: true, stops: { where: { isActive: true }, select: { id: true, name: true, monthlyFee: true } } } });
  if (!found) return { ok: false, error: "notFound" };
  const route = found;
  for (const id of stopFees.keys()) if (!route.stops.some((s) => s.id === id)) return { ok: false, error: "notFound" };
  const dec = (v: string | null) => (v === null ? null : new Prisma.Decimal(v));
  await sdb.$transaction(async (tx) => {
    await tx.transportRoute.update({ where: { id: route.id }, data: { monthlyFee: dec(fee) } });
    for (const s of route.stops) if (stopFees.has(s.id)) await tx.routeStop.update({ where: { id: s.id }, data: { monthlyFee: dec(stopFees.get(s.id) ?? null) } });
    const stopsLine = (pick: (s: (typeof route.stops)[number]) => string | null) => route.stops.map((s) => `${s.name}: ${pick(s) ?? "—"}`).join(", ") || null;
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "TransportFee", entityId: route.name,
      before: { route: money(route.monthlyFee), stops: stopsLine((s) => money(s.monthlyFee)) },
      after: { route: fee, stops: stopsLine((s) => (stopFees.has(s.id) ? stopFees.get(s.id) ?? null : money(s.monthlyFee))) },
    });
  });
  return { ok: true };
}

/** The "Transport Fee" type, made the first time (monthly). */
async function feeType(sdb: SchoolDb, schoolId: number, make: boolean) {
  const found = await sdb.feeType.findFirst({ where: { nameEn: TRANSPORT_FEE_TYPE.nameEn }, select: { id: true, nameBn: true, isActive: true, lateFeeRule: { select: { dueDay: true, isActive: true } } } });
  if (found || !make) return found;
  return sdb.feeType.create({ data: { schoolId, nameBn: TRANSPORT_FEE_TYPE.nameBn, nameEn: TRANSPORT_FEE_TYPE.nameEn, frequency: "MONTHLY" }, select: { id: true, nameBn: true, isActive: true, lateFeeRule: { select: { dueDay: true, isActive: true } } } });
}

/** What billing up to `today`'s month would make, per current session (nothing is written). */
async function plan(sdb: SchoolDb, type: { id: number; nameBn: string; lateFeeRule: { dueDay: number; isActive: boolean } | null } | null, today: string) {
  const month = today.slice(0, 7);
  const rows = await sdb.transportAssignment.findMany({
    where: { enrollment: { status: "ACTIVE", student: { status: "ACTIVE" }, session: { isCurrent: true } } },
    select: {
      id: true, enrollmentId: true, startedOn: true, endedOn: true,
      route: { select: { name: true, monthlyFee: true } }, stop: { select: { name: true, monthlyFee: true } },
      enrollment: { select: { sessionId: true, session: { select: { startDate: true, endDate: true } }, discounts: { where: { isActive: true }, select: { id: true, feeTypeId: true, type: true, value: true, reason: true } } } },
    },
  });
  const bySession = new Map<number, { session: { start: string; end: string }; rides: Ride[] }>();
  const discounts = new Map<number, { id: number; feeTypeId: number | null; type: "PERCENT" | "FIXED"; value: string; reason: string }[]>();
  for (const r of rows) {
    const s = bySession.get(r.enrollment.sessionId) ?? { session: { start: ymdOf(r.enrollment.session.startDate), end: ymdOf(r.enrollment.session.endDate) }, rides: [] };
    s.rides.push({ assignmentId: r.id, enrollmentId: r.enrollmentId, startedOn: ymdOf(r.startedOn), endedOn: r.endedOn ? ymdOf(r.endedOn) : null, routeFee: money(r.route.monthlyFee), stopFee: money(r.stop.monthlyFee), route: r.route.name, stop: r.stop.name });
    bySession.set(r.enrollment.sessionId, s);
    discounts.set(r.enrollmentId, r.enrollment.discounts.map((d) => ({ ...d, value: amountText(d.value) })));
  }
  const existing = type
    ? new Set((await sdb.invoice.findMany({ where: { feeTypeId: type.id, enrollmentId: { in: [...discounts.keys()] } }, select: { enrollmentId: true, feeTypeId: true, periodYear: true, periodMonth: true, examId: true } })).map(invoiceKey))
    : new Set<string>();
  const dueDay = type?.lateFeeRule?.isActive ? type.lateFeeRule.dueDay : undefined;
  return [...bySession.entries()].map(([sessionId, s]) => ({
    sessionId,
    ...planTransportInvoices({ session: s.session, feeType: { id: type?.id ?? 0, nameBn: type?.nameBn ?? TRANSPORT_FEE_TYPE.nameBn }, upTo: month, dueDay, rides: s.rides, discounts, existing }),
  }));
}

/** The fee page's preview: invoices to make, their total, rides without a fee, months already billed. */
export async function previewTransport(sdb: SchoolDb, today: string) {
  const type = await feeType(sdb, 0, false);
  if (type && !type.isActive) return { count: 0, total: "0.00", noFee: 0, already: 0, off: true };
  const p = await plan(sdb, type, today);
  const all = p.flatMap((x) => x.invoices);
  return { count: all.length, total: plannedTotal(all), noFee: p.reduce((s, x) => s + x.noFee, 0), already: p.reduce((s, x) => s + x.already, 0), off: false };
}

/** Bill the transport fee up to `today`'s month (the job: actorId null). Logged; the families' bell. */
export async function billTransport(sdb: SchoolDb, schoolId: number, actorId: number | null, today: string) {
  const existingType = await feeType(sdb, schoolId, false);
  if (existingType && !existingType.isActive) return { made: 0, total: "0.00" }; // the school switched the fee type off
  const first = await plan(sdb, existingType ?? { id: 0, nameBn: TRANSPORT_FEE_TYPE.nameBn, lateFeeRule: null }, today);
  if (!first.some((x) => x.invoices.length)) return { made: 0, total: "0.00" };
  const type = existingType ?? (await feeType(sdb, schoolId, true))!;
  const since = new Date();
  const planned = existingType ? first : await plan(sdb, type, today); // with the real fee type id
  let made = 0;
  for (const p of planned) made += await writeInvoices(sdb, schoolId, p.sessionId, type.id, p.invoices);
  const total = plannedTotal(planned.flatMap((x) => x.invoices));
  if (made > 0) {
    await audit(sdb, { schoolId, userId: actorId, action: "GENERATE", entity: "Invoice", entityId: TRANSPORT_FEE_TYPE.nameEn, after: { upTo: today.slice(0, 7), invoices: made, total, ...(actorId ? {} : { by: "monthly job" }) } });
    if (actorId) await notifyNewInvoices(sdb, schoolId, since); // the job tells families once for all its fees
  }
  return { made, total };
}
