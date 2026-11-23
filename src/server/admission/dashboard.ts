// The admission dashboard on a circular's page (T10.1). Always `sdb`. Numbers:
// services/admission-dashboard.ts. Reads one circular's applications once.
import "server-only";
import { toDhakaYmd } from "@/lib/dates";
import { UPAZILAS } from "@/lib/geo/areas";
import { amountText } from "@/lib/money";
import type { SchoolDb } from "@/server/db/school-db";
import { daily, funnel, money, people, type DashApp } from "@/server/services/admission-dashboard";
import { subjectCounts } from "./application-subjects";

const UPAZILA = new Map(UPAZILAS.map((u) => [u.id, u]));

const upazilaOf = (place: unknown): number | null => {
  if (!place || typeof place !== "object") return null;
  const u = Number((place as Record<string, unknown>).upazila);
  return Number.isInteger(u) && u > 0 ? u : null;
};

export async function admissionDashboard(sdb: SchoolDb, circularId: number, today: string) {
  const c = await sdb.admissionCircular.findUnique({
    where: { id: circularId },
    select: { applyFrom: true, applyTo: true, seats: { orderBy: { class: { order: "asc" } }, select: { id: true, seats: true, class: { select: { nameBn: true, nameEn: true } } } } },
  });
  if (!c) return null;
  const rows = await sdb.admissionApplication.findMany({
    where: { circularId },
    select: {
      seatId: true, status: true, gender: true, createdAt: true, presentPlace: true, confirmedAt: true, seat: { select: { fee: true } },
      payments: { select: { purpose: true, status: true, method: true, amount: true } },
    },
  });
  const apps: DashApp[] = rows.map((r) => ({
    seatId: r.seatId, status: r.status, gender: r.gender, day: toDhakaYmd(r.createdAt), upazila: upazilaOf(r.presentPlace),
    fee: amountText(r.seat.fee), confirmed: !!r.confirmedAt,
    payments: r.payments.map((p) => ({ purpose: p.purpose, status: p.status, method: p.method, amount: amountText(p.amount) })),
  }));
  const seats = c.seats.map((s) => {
    const row = funnel(apps.filter((a) => a.seatId === s.id));
    return { seatId: s.id, class: s.class, seats: s.seats, row, left: Math.max(0, s.seats - row.admitted) };
  });
  const total = funnel(apps);
  const days = apps.map((a) => a.day).sort();
  const from = [toDhakaYmd(c.applyFrom), days[0]].filter(Boolean).sort()[0]!;
  const last = [toDhakaYmd(c.applyTo), days.at(-1)].filter((d): d is string => !!d).sort().at(-1)!;
  const p = people(apps);
  const subjects = await subjectCounts(sdb, circularId); // T10.10
  return {
    subjects: subjects.map((x) => ({ ...x, class: c.seats.find((s) => s.id === x.seatId)?.class ?? null })),
    seats,
    total: { seats: c.seats.reduce((n, s) => n + s.seats, 0), row: total, left: seats.reduce((n, s) => n + s.left, 0) },
    daily: from <= today ? daily(days, from, last < today ? last : today) : [],
    money: money(apps),
    gender: p.gender,
    areas: p.areas.map((a) => ({ ...a, bn: UPAZILA.get(a.upazila)?.bn ?? "—", en: UPAZILA.get(a.upazila)?.en ?? "—" })),
    others: p.others,
    unknown: p.unknown,
  };
}
export type AdmissionDashboard = NonNullable<Awaited<ReturnType<typeof admissionDashboard>>>;
