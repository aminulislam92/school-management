// The subject list's filters (/admin/students/subjects, its Excel and PDF): class, section, group,
// a student (name / ID / roll), read from the address the same way everywhere, and narrowed to
// what this user may see (a teacher: their own classes and sections).
import "server-only";
import type { Role } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { listSessions, studentScope } from "./list";
import type { SubjectFilter } from "./subject-list";

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const idOf = (v: string | string[] | undefined) => {
  const n = Number(one(v));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** The address's filters plus the choices for the filter bar; `filter` is null until a class is picked. */
export async function subjectFilterFor(sdb: SchoolDb, user: { id: number; roles: readonly Role[] }, params: Params) {
  const { viewingIds } = await listSessions(sdb);
  const scope = await studentScope(sdb, user, viewingIds);
  const counts = await sdb.enrollment.groupBy({ by: ["sectionId"], where: { sessionId: { in: viewingIds }, status: "ACTIVE", student: { status: "ACTIVE" } }, _count: { _all: true } });
  const sections = (
    await sdb.section.findMany({
      where: { id: { in: counts.map((c) => c.sectionId) } },
      orderBy: [{ class: { order: "asc" } }, { name: "asc" }],
      select: { id: true, name: true, classId: true, groupId: true, class: { select: { id: true, nameBn: true, nameEn: true, hasGroups: true } } },
    })
  )
    .filter((s) => scope.all || scope.sectionIds.includes(s.id) || scope.classIds.includes(s.classId))
    .map((s) => ({ ...s, students: counts.find((c) => c.sectionId === s.id)?._count._all ?? 0 }));
  const classes = [...new Map(sections.map((s) => [s.classId, s.class])).values()];
  const groups = await sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } });

  let sectionId = idOf(params.section);
  const section = sections.find((s) => s.id === sectionId) ?? null;
  if (!section) sectionId = null;
  // an old link with only the section: its class
  const classId = idOf(params.class) ?? section?.classId ?? null;
  const cls = classes.find((c) => c.id === classId) ?? null;
  if (section && cls && section.classId !== cls.id) sectionId = null;
  const groupId = cls?.hasGroups ? idOf(params.group) : null;
  const q = one(params.q).trim().slice(0, 60);
  // a teacher sees a whole class only where they teach a subject in it; otherwise their own sections
  const allowed = cls && !scope.all && !scope.classIds.includes(cls.id) ? sections.filter((s) => s.classId === cls.id).map((s) => s.id) : null;
  const filter: SubjectFilter | null = cls ? { classId: cls.id, sectionId, groupId: groups.some((g) => g.id === groupId) ? groupId : null, q, sectionIds: allowed } : null;
  return { viewingIds, classes, sections, groups, filter };
}

/** The same filters as an address query ("class=3&section=12&q=রহিম"). */
export const filterQuery = (f: SubjectFilter) =>
  new URLSearchParams(
    Object.entries({ class: f.classId, section: f.sectionId, group: f.groupId, q: f.q })
      .filter(([, v]) => v !== null && v !== "")
      .map(([k, v]) => [k, String(v)]),
  ).toString();

/** "নবম শ্রেণি · ক · বিজ্ঞান · খোঁজ: রহিম" — what the list shows, for the Excel / PDF title. */
export async function subjectListTitle(sdb: SchoolDb, data: { class: { nameBn: string; nameEn: string } }, f: SubjectFilter, bn: boolean) {
  const [section, group] = await Promise.all([
    f.sectionId ? sdb.section.findUnique({ where: { id: f.sectionId }, select: { name: true } }) : null,
    f.groupId ? sdb.group.findUnique({ where: { id: f.groupId }, select: { nameBn: true, nameEn: true } }) : null,
  ]);
  return [bn ? data.class.nameBn : data.class.nameEn, section?.name, group ? (bn ? group.nameBn : group.nameEn) : null, f.q ? `"${f.q}"` : null].filter(Boolean).join(" · ");
}
