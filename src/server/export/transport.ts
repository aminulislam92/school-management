// A route's list (T17.5) as Excel or PDF (/api/export/transport-riders?route=…&format=pdf): for the
// bus helper — the route, vehicle, driver and helper with phones, the times; then everyone riding
// now, stop by stop in the route's order: the student, Student ID, class-section, roll and the
// first guardian's phone (to call when a child isn't at the stop). Nothing else about the student.
import "server-only";
import type { Role } from "@prisma/client";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { SchoolDb } from "@/server/db/school-db";
import type { XlsxInput } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export async function transportRidersWorkbook(sdb: SchoolDb, school: { id: number; nameBn: string; nameEn: string }, _user: { id: number; roles: readonly Role[] }, params: Params, now = new Date()) {
  const routeId = Number(one(params.route));
  if (!Number.isInteger(routeId) || routeId <= 0) return null;
  const route = await sdb.transportRoute.findFirst({
    where: { id: routeId },
    select: {
      name: true, morningStart: true, afternoonStart: true,
      vehicle: { select: { number: true, seats: true, driverName: true, driverPhone: true, helperName: true, helperPhone: true } },
      stops: { where: { isActive: true }, orderBy: { position: "asc" }, select: { id: true, name: true, morningTime: true, afternoonTime: true } },
    },
  });
  if (!route) return null;
  const riders = await sdb.transportAssignment.findMany({
    where: { routeId, status: "ACTIVE" },
    select: {
      stopId: true,
      enrollment: {
        select: {
          roll: true, class: { select: { nameBn: true, nameEn: true, order: true } }, section: { select: { name: true } },
          student: { select: { studentCode: true, nameBn: true, nameEn: true, guardians: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { guardian: { select: { phone: true } } } } } },
        },
      },
    },
  });
  const t = await getTranslations("transport.list");
  const te = await getTranslations("exportFiles");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const v = route.vehicle;
  const lines = [
    v ? t("vehicleLine", { number: v.number, seats: v.seats }) : null,
    v && (v.driverName || v.driverPhone) ? t("driverLine", { name: v.driverName ?? "—", phone: v.driverPhone ?? "—" }) : null,
    v && (v.helperName || v.helperPhone) ? t("helperLine", { name: v.helperName ?? "—", phone: v.helperPhone ?? "—" }) : null,
    route.morningStart || route.afternoonStart ? t("leaves", { morning: route.morningStart ?? "—", afternoon: route.afternoonStart ?? "—" }) : null,
  ].filter((x): x is string => !!x);
  const order = new Map(route.stops.map((s, i) => [s.id, i]));
  const sorted = [...riders].sort((a, b) =>
    (order.get(a.stopId) ?? 999) - (order.get(b.stopId) ?? 999) || a.enrollment.class.order - b.enrollment.class.order || a.enrollment.section.name.localeCompare(b.enrollment.section.name) || a.enrollment.roll - b.enrollment.roll);
  const stopOf = new Map(route.stops.map((s) => [s.id, s]));
  const table: XlsxInput = {
    sheetName: route.name.slice(0, 31),
    title: `${bn ? school.nameBn : school.nameEn} — ${t("title", { route: route.name })}`,
    subtitle: [...lines, te("count", { n: sorted.length }), te("made", { when: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) })],
    columns: [
      { header: t("cols.stop"), width: 22 },
      { header: t("cols.times"), width: 13, kind: "text" },
      { header: t("cols.n"), width: 5, kind: "number" },
      { header: t("cols.student"), width: 26 },
      { header: t("cols.id"), width: 14, kind: "text" },
      { header: t("cols.class"), width: 16 },
      { header: t("cols.roll"), width: 6, kind: "number" },
      { header: t("cols.phone"), width: 14, kind: "text" },
    ],
    rows: sorted.map((r, i) => {
      const s = stopOf.get(r.stopId);
      const e = r.enrollment;
      return [
        s?.name ?? "", s ? [s.morningTime, s.afternoonTime].filter(Boolean).join(" / ") : "", i + 1,
        bn ? e.student.nameBn : e.student.nameEn || e.student.nameBn, e.student.studentCode,
        `${bn ? e.class.nameBn || e.class.nameEn : e.class.nameEn} — ${e.section.name}`, e.roll, e.student.guardians[0]?.guardian.phone ?? "",
      ];
    }),
  };
  return { table, fileName: `route-${routeId}-${now.toISOString().slice(0, 10)}` };
}
