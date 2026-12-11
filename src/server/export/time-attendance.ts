// The people on the machines as Excel (T23.3) and the staff's month (T23.7).
// The people on the machines as Excel (T23.3): PIN, name, class or post, card — the card column
// is the one to fill in and upload back (people page). The same filter as the page.
import "server-only";
import type { Role } from "@prisma/client";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { isYm } from "@/server/services/attendance";
import { hoursText } from "@/server/services/ta-month";
import { staffMonth } from "@/server/time-attendance/reports";
import type { SchoolDb } from "@/server/db/school-db";
import { listPeople } from "@/server/time-attendance/people";
import { parsePeopleQuery } from "@/server/time-attendance/people-query";
import type { XlsxInput } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;

export async function taPeopleWorkbook(sdb: SchoolDb, school: { nameBn: string; nameEn: string }, _user: { id: number; roles: readonly Role[] }, params: Params): Promise<{ table: XlsxInput; fileName: string }> {
  const t = await getTranslations("timeAttendance.people");
  const bn = (await getLocale()) === "bn";
  const f = parsePeopleQuery(params);
  const rows = await listPeople(sdb, f);
  const yes = (b: boolean) => (b ? "✓" : "");
  return {
    fileName: `machine-people-${f.who}`,
    table: {
      sheetName: t(`who.${f.who}`),
      title: `${bn ? school.nameBn : school.nameEn} — ${t("title")}`,
      subtitle: [t("excelHint")],
      columns: [
        { header: "PIN", width: 10, kind: "number" },
        { header: t("cols.name"), width: 28 },
        { header: t(f.who === "staff" ? "cols.post" : "cols.class"), width: 22 },
        { header: t("cols.roll"), width: 7, kind: "number" },
        { header: t("cols.card"), width: 16, kind: "text" },
        { header: t("methods.finger"), width: 8 },
        { header: t("methods.face"), width: 8 },
        { header: t("methods.palm"), width: 8 },
      ],
      rows: rows.map((r) => [r.pin, (bn ? r.nameBn : null) || r.nameEn, r.place, r.roll, r.cardNo, yes(r.hasFinger), yes(r.hasFace), yes(r.hasPalm)]),
    },
  };
}

/** The staff's month from the machines (T23.7, ?month=YYYY-MM): totals per person, as Excel or PDF. */
export async function taStaffMonthWorkbook(sdb: SchoolDb, school: { nameBn: string; nameEn: string }, _user: { id: number; roles: readonly Role[] }, params: Params): Promise<{ table: XlsxInput; fileName: string } | null> {
  const ym = typeof params.month === "string" ? params.month : "";
  if (!isYm(ym)) return null;
  const t = await getTranslations("timeAttendance.monthly");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const m = await staffMonth(sdb, ym, toDhakaYmd(new Date()));
  const month = format.dateTime(dateOnly(`${ym}-01`), { month: "long", year: "numeric", timeZone: "UTC" });
  return {
    fileName: `staff-time-attendance-${ym}`,
    table: {
      sheetName: ym,
      title: `${bn ? school.nameBn : school.nameEn} — ${t("title")}: ${month}`,
      subtitle: m.lateToAbsent > 0 ? [t("lateCutNote", { n: m.lateToAbsent })] : [],
      columns: [
        { header: "PIN", width: 9, kind: "number" },
        { header: t("cols.name"), width: 26 },
        { header: t("cols.post"), width: 18 },
        { header: t("cols.present"), width: 9, kind: "number" },
        { header: t("cols.late"), width: 9, kind: "number" },
        { header: t("cols.absent"), width: 9, kind: "number" },
        { header: t("cols.leave"), width: 9, kind: "number" },
        { header: t("cols.halfDays"), width: 9, kind: "number" },
        { header: t("cols.lateCut"), width: 9, kind: "number" },
        { header: t("cols.lateMinutes"), width: 11, kind: "number" },
        { header: t("cols.earlyMinutes"), width: 11, kind: "number" },
        { header: t("cols.worked"), width: 11 },
      ],
      rows: m.staff.map((s) => [s.pin, (bn ? s.nameBn : null) || s.nameEn, s.designation, s.tally.present, s.tally.late, s.tally.absent, s.tally.leave, s.halfDays, s.lateAbsent, s.lateMinutes, s.earlyMinutes, hoursText(s.workedMinutes)]),
    },
  };
}
