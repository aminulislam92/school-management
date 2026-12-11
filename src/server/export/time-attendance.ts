// The people on the machines as Excel (T23.3): PIN, name, class or post, card — the card column
// is the one to fill in and upload back (people page). The same filter as the page.
import "server-only";
import type { Role } from "@prisma/client";
import { getLocale, getTranslations } from "next-intl/server";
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
