// Every class's elective subjects as a student chooses them (a two-paper subject once, as its
// parent), with their 4th-only flag, the subject a 4th needs as a main one (the school's, else the
// board's rule: services/electives.ts neededFor) and the class/group rules. Shared by the
// admission form, the online application (T10.9) and its check. Public data (names and codes).
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { type ClassRule, neededFor, type OfferedElective } from "@/server/services/electives";

export async function electiveOffer(sdb: SchoolDb, classIds?: readonly number[]): Promise<{ electives: OfferedElective[]; rules: ClassRule[] }> {
  const inClasses = classIds ? { classId: { in: [...classIds] } } : {};
  const [rows, rules] = await Promise.all([
    sdb.classSubject.findMany({
      where: { ...inClasses, type: "OPTIONAL", subject: { isActive: true } },
      orderBy: [{ sortOrder: "asc" }],
      select: { classId: true, groupId: true, fourthOnly: true, fourthNeedsId: true, subject: { select: { id: true, code: true, nameBn: true, nameEn: true, paperOf: { select: { id: true, code: true, nameBn: true, nameEn: true } } } } },
    }),
    sdb.electiveRule.findMany({ where: inClasses, select: { classId: true, groupId: true, pick: true, fourthRequired: true } }),
  ]);
  const choices = new Map<string, OfferedElective>();
  for (const e of rows) {
    const s = e.subject.paperOf ?? e.subject; // a paper → its two-paper parent
    choices.set(`${e.classId}:${e.groupId}:${s.id}`, { classId: e.classId, groupId: e.groupId, id: s.id, code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, fourthOnly: e.fourthOnly, needs: e.fourthNeedsId });
  }
  // no subject named by the school: the board's rule (Agriculture/Home Science 4th → Biology main)
  const electives = [...choices.values()];
  for (const c of electives) {
    const alongside = electives.filter((x) => x.classId === c.classId && (x.groupId === null || c.groupId === null || x.groupId === c.groupId));
    c.needs = neededFor(c.needs, c.code, c.fourthOnly, alongside);
  }
  return { electives, rules };
}
