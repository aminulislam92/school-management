// A school's setup as the demo import lists need it (src/server/demo/import-demo.ts): its classes,
// sections, groups, elective subjects and rules, the religions each class teaches, and the first
// free roll of each section this session. Takes the plain Prisma client (a development script
// and its test; the school is the argument), so no "server-only" here.
import type { PrismaClient, Religion } from "@prisma/client";
import type { DemoSetup } from "./import-demo";
import { neededFor } from "@/server/services/electives";

export async function loadDemoSetup(db: PrismaClient, schoolId: number): Promise<DemoSetup | null> {
  const [sessions, classes, sections, groups, optional, rules, religion] = await Promise.all([
    db.academicSession.findMany({ where: { schoolId, isCurrent: true }, select: { id: true, type: true, startDate: true } }),
    db.schoolClass.findMany({ where: { schoolId, isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, order: true, hasGroups: true, level: true } }),
    db.section.findMany({ where: { schoolId, isActive: true }, select: { id: true, classId: true, name: true, groupId: true } }),
    db.group.findMany({ where: { schoolId, isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } }),
    db.classSubject.findMany({
      where: { class: { schoolId }, type: "OPTIONAL", subject: { isActive: true } },
      select: { classId: true, groupId: true, fourthOnly: true, fourthNeedsId: true, subject: { select: { id: true, code: true, paperOf: { select: { id: true, code: true } } } } },
    }),
    db.electiveRule.findMany({ where: { class: { schoolId } }, select: { classId: true, groupId: true, pick: true, fourthRequired: true } }),
    db.classSubject.findMany({ where: { class: { schoolId }, type: "RELIGION", subject: { isActive: true } }, select: { classId: true, subject: { select: { religion: true } } } }),
  ]);
  const schoolSession = sessions.find((s) => s.type === "SCHOOL") ?? sessions[0];
  if (!schoolSession) return null;
  const sessionOf = (level: string) => sessions.find((s) => s.type === (level === "HIGHER_SECONDARY" ? "COLLEGE" : "SCHOOL"));

  // the regulars' rolls already taken this session (irregular board candidates sit at 901 …): the lists start after them
  const taken = await db.enrollment.groupBy({ by: ["sessionId", "sectionId"], where: { schoolId, sessionId: { in: sessions.map((s) => s.id) }, status: { not: "IRREGULAR" } }, _max: { roll: true } });
  const firstRoll: Record<number, number> = {};
  for (const s of sections) {
    const cls = classes.find((c) => c.id === s.classId);
    const session = cls && sessionOf(cls.level);
    firstRoll[s.id] = (taken.find((t) => t.sectionId === s.id && t.sessionId === session?.id)?._max.roll ?? 0) + 1;
  }
  // a two-paper subject is one choice (its parent), as on the admission form
  const electives = new Map<string, DemoSetup["electives"][number]>();
  for (const e of optional) {
    const s = e.subject.paperOf ?? e.subject;
    electives.set(`${e.classId}:${e.groupId}:${s.id}`, { classId: e.classId, groupId: e.groupId, id: s.id, code: s.code, fourthOnly: e.fourthOnly, needs: e.fourthNeedsId });
  }
  for (const c of electives.values()) {
    const alongside = [...electives.values()].filter((x) => x.classId === c.classId && (x.groupId === null || c.groupId === null || x.groupId === c.groupId));
    c.needs = neededFor(c.needs, c.code, c.fourthOnly, alongside); // the board's rule when the school named none
  }
  const religionsByClass: Record<number, Religion[]> = {};
  for (const r of religion) if (r.subject.religion) religionsByClass[r.classId] = [...new Set([...(religionsByClass[r.classId] ?? []), r.subject.religion])];

  return {
    sessionYear: schoolSession.startDate.getUTCFullYear(),
    classes: classes.filter((c) => sessionOf(c.level)),
    sections,
    groups,
    electives: [...electives.values()],
    electiveRules: rules,
    religionsByClass,
    firstRoll,
  };
}
