// The dashboard's "the school at a glance": students now studying (current session, active),
// by gender and by class / group, and active teachers and staff by gender.
// Rules (adding up, ordering) are in ./head-count-rules.ts; this file only asks the database.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { classRows, staffCounts, type GenderKey } from "./head-count-rules";

const GENDERS: GenderKey[] = ["MALE", "FEMALE", "OTHER"];
/** The same "studying now" as the rest of the dashboard: current session, enrollment and student active. */
const studying = { status: "ACTIVE" as const, session: { isCurrent: true }, student: { status: "ACTIVE" as const } };

/** Students by class, group and gender: three small counts (one per gender) instead of loading every student. */
export async function studentHeadCount(sdb: SchoolDb) {
  const [perGender, classes, groups] = await Promise.all([
    Promise.all(
      GENDERS.map((gender) =>
        sdb.enrollment.groupBy({ by: ["classId", "groupId"], where: { ...studying, student: { ...studying.student, gender } }, _count: { _all: true } }),
      ),
    ),
    sdb.schoolClass.findMany({ orderBy: [{ order: "asc" }, { id: "asc" }], select: { id: true, nameBn: true, nameEn: true } }),
    sdb.group.findMany({ select: { id: true, nameBn: true, nameEn: true } }),
  ]);
  const counts = perGender.flatMap((rows, i) => rows.map((r) => ({ classId: r.classId, groupId: r.groupId, gender: GENDERS[i], n: r._count._all })));
  const { rows, total } = classRows(counts, classes.map((c) => c.id));
  return {
    rows,
    total,
    classes: new Map(classes.map((c) => [c.id, c])),
    groups: new Map(groups.map((g) => [g.id, g])),
  };
}

/** Active teachers and staff (switched-off ones left out), by gender. */
export async function staffHeadCount(sdb: SchoolDb) {
  const rows = await sdb.staff.groupBy({ by: ["category", "gender"], where: { isActive: true }, _count: { _all: true } });
  return staffCounts(rows.map((r) => ({ category: r.category, gender: r.gender, n: r._count._all })));
}
