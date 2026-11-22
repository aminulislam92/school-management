// The rules for "this student sits in this section, with this roll, group and electives".
// Used by admission and by editing, so both follow exactly the same rules.
// Every id is loaded through `sdb`: another school's section is simply not found.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { checkElectives, ruleFor, neededFor } from "@/server/services/electives";
import { hasReligionSubject } from "@/server/services/marks";
import type { Religion } from "@prisma/client";
import type { EnrollmentInput } from "./admission-schema";

export type EnrollmentCheck =
  | {
      ok: true;
      session: { id: number; type: "SCHOOL" | "COLLEGE" };
      section: { id: number; name: string; capacity: number | null };
      cls: { id: number; order: number };
      groupId: number | null;
      /** The subject rows to store: a two-paper subject picked as its parent becomes its papers. */
      electiveRows: number[];
    }
  | { ok: false; field: string; code: string };

const fail = (field: string, code: string) => ({ ok: false as const, field, code });

/**
 * @param exceptEnrollmentId when editing: the student's own enrollment doesn't count
 *   as "roll taken" or as a filled seat.
 * @param keepSectionId when editing: the section the student already sits in is fine
 *   even if it was switched off since (fixing a typo shouldn't force a move).
 */
export async function checkEnrollment(
  sdb: SchoolDb,
  en: EnrollmentInput,
  { exceptEnrollmentId, keepSectionId }: { exceptEnrollmentId?: number; keepSectionId?: number } = {},
): Promise<EnrollmentCheck> {
  // Session, section, class — all this school's (through sdb) and switched on.
  const [session, section] = await Promise.all([
    sdb.academicSession.findUnique({ where: { id: en.sessionId }, select: { id: true, type: true } }),
    sdb.section.findUnique({
      where: { id: en.sectionId },
      select: { id: true, name: true, isActive: true, groupId: true, capacity: true, class: { select: { id: true, isActive: true, level: true, order: true, hasGroups: true } } },
    }),
  ]);
  if (!session) return fail("enrollment.sessionId", "session");
  const kept = section !== null && section.id === keepSectionId;
  if (!section || (!kept && (!section.isActive || !section.class.isActive))) return fail("enrollment.sectionId", "section");
  const cls = section.class;
  // Classes 11–12 belong to college sessions, Play–10 to school sessions.
  if ((cls.level === "HIGHER_SECONDARY") !== (session.type === "COLLEGE")) return fail("enrollment.sessionId", "sessionType");

  // Group: required where the class has groups; a group-section fixes it.
  let groupId = en.groupId;
  if (!cls.hasGroups) {
    if (groupId !== null) return fail("enrollment.groupId", "group");
  } else {
    groupId ??= section.groupId;
    if (groupId === null) return fail("enrollment.groupId", "groupRequired");
    if (section.groupId !== null && section.groupId !== groupId) return fail("enrollment.groupId", "groupNotSection");
    if (!(await sdb.group.findUnique({ where: { id: groupId }, select: { isActive: true } }))?.isActive) return fail("enrollment.groupId", "group");
  }

  // Electives: only this class's elective (OPTIONAL) subjects for this group, by its rule:
  // how many, a 4th required, 4th-only subjects (services/electives.ts).
  const [candidates, rules] = await Promise.all([
    sdb.classSubject.findMany({
      where: { classId: cls.id, type: "OPTIONAL", OR: [{ groupId: null }, { groupId }] },
      select: { fourthOnly: true, fourthNeedsId: true, subject: { select: { id: true, code: true, paperOfId: true, paperOf: { select: { code: true } } } } },
    }),
    sdb.electiveRule.findMany({ where: { classId: cls.id }, select: { groupId: true, pick: true, fourthRequired: true } }),
  ]);
  const papersOf = new Map<number, number[]>();
  const fourthOnly = new Set<number>();
  const needs = new Map<number, number>();
  const codes = new Map<number, string>();
  for (const c of candidates) {
    const key = c.subject.paperOfId ?? c.subject.id;
    papersOf.set(key, [...(papersOf.get(key) ?? []), c.subject.id]);
    codes.set(key, c.subject.paperOf?.code ?? c.subject.code);
    if (c.fourthOnly) fourthOnly.add(key);
    if (c.fourthNeedsId) needs.set(key, c.fourthNeedsId);
  }
  // no subject named by the school: the board's rule (Agriculture/Home Science 4th → Biology main)
  const alongside = [...codes].map(([id, code]) => ({ id, code }));
  for (const [id, code] of codes) {
    const n = neededFor(needs.get(id), code, fourthOnly.has(id), alongside);
    if (n) needs.set(id, n);
  }
  if (en.electiveSubjectIds.some((id) => !papersOf.has(id))) return fail("enrollment.electiveSubjectIds", "electiveNotOffered");
  const wrong = checkElectives(en.electiveSubjectIds, en.optionalSubjectId, [...papersOf.keys()].map((id) => ({ id, fourthOnly: fourthOnly.has(id), needs: needs.get(id) ?? null })), ruleFor(rules, groupId));
  if (wrong?.code === "fourthNeeds") {
    // say which subject: "কৃষিশিক্ষা ৪র্থ হলে 138 জীববিজ্ঞান মূল বিষয় হিসেবে নিতে হবে"
    const s = await sdb.subject.findUnique({ where: { id: wrong.subjectId! }, select: { code: true } });
    return fail("enrollment.electiveSubjectIds", `fourthNeeds:${s?.code ?? ""}`);
  }
  if (wrong) return fail(wrong.field === "electives" ? "enrollment.electiveSubjectIds" : "enrollment.optionalSubjectId", wrong.n ? `${wrong.code}:${wrong.n}` : wrong.code);
  const electiveRows = en.electiveSubjectIds.flatMap((id) => papersOf.get(id)!);

  // Roll free in this session + section; seats left.
  const notMe = exceptEnrollmentId ? { id: { not: exceptEnrollmentId } } : {};
  const [rollTaken, seated] = await Promise.all([
    sdb.enrollment.count({ where: { sessionId: session.id, sectionId: section.id, roll: en.roll, ...notMe } }),
    section.capacity ? sdb.enrollment.count({ where: { sessionId: session.id, sectionId: section.id, status: "ACTIVE", ...notMe } }) : Promise.resolve(0),
  ]);
  if (rollTaken) return fail("enrollment.roll", "rollTaken");
  if (section.capacity && seated >= section.capacity) return fail("enrollment.sectionId", `sectionFull:${section.capacity}`);

  return {
    ok: true,
    session: { id: session.id, type: session.type },
    section: { id: section.id, name: section.name, capacity: section.capacity },
    cls: { id: cls.id, order: cls.order },
    groupId,
    electiveRows,
  };
}

/** The class has religion subjects but none for this student's religion (and group): warn. */
export async function missingReligionSubject(sdb: SchoolDb, classId: number, groupId: number | null, religion: Religion): Promise<boolean> {
  const rows = await sdb.classSubject.findMany({ where: { classId, type: "RELIGION" }, select: { type: true, groupId: true, subject: { select: { religion: true } } } });
  return hasReligionSubject(rows.map((r) => ({ type: r.type, groupId: r.groupId, religion: r.subject.religion })), { groupId, religion }) === false;
}
