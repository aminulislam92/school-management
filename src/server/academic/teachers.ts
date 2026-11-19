// Who teaches what (ADMIN, US-2.5): per session, per section —
//   - the class teacher (one per section),
//   - a teacher for each subject (paper) the section studies.
// Always called with `sdb`. These rows decide what a teacher may see and do later
// (their students, attendance, marks), so every id from the form is loaded through
// `sdb` first: sdb checks the section, but not the staff, subject or session ids.
import "server-only";
import type { Level, Role, SessionType } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { looseName } from "./class-subject-import-schema";
import { pickByCode } from "./subject-schema";
import type { TeacherLine } from "./teacher-import-schema";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Class 11–12 run on a COLLEGE session, everything else on a SCHOOL session. */
export const sessionTypeOf = (level: Level): SessionType => (level === "HIGHER_SECONDARY" ? "COLLEGE" : "SCHOOL");

const TEACHING_ROLES: readonly Role[] = ["TEACHER", "CLASS_TEACHER"];

/** Sessions a class can use, newest first, and the one to show (asked → current → newest). */
export async function sessionsForClass(sdb: SchoolDb, level: Level, wanted?: number) {
  const sessions = await sdb.academicSession.findMany({
    where: { type: sessionTypeOf(level) },
    orderBy: [{ startDate: "desc" }, { id: "desc" }],
    select: { id: true, name: true, isCurrent: true, startDate: true },
  });
  const session = sessions.find((s) => s.id === wanted) ?? sessions.find((s) => s.isCurrent) ?? sessions[0] ?? null;
  // The session just before it: where "copy from last year" copies from.
  const previous = session ? (sessions.find((s) => s.startDate < session.startDate) ?? null) : null;
  return { sessions, session, previous };
}

/**
 * The subjects (papers) one section studies: subjects for the whole class, plus its
 * group's subjects. A section without a group in a class with groups (mixed) gets all.
 */
function subjectsOfSection<T extends { groupId: number | null; subject: { id: number } }>(rows: T[], section: { groupId: number | null }, classHasGroups: boolean) {
  const mine = rows.filter((r) => r.groupId === null || r.groupId === section.groupId || (classHasGroups && section.groupId === null));
  const seen = new Set<number>();
  return mine.filter((r) => (seen.has(r.subject.id) ? false : (seen.add(r.subject.id), true)));
}

/** Everything the teachers page needs for one class in one session. */
export async function teacherBoard(sdb: SchoolDb, cls: { id: number; hasGroups: boolean }, sessionId: number) {
  const [sections, classSubjects, staff, assigned, classTeachers] = await Promise.all([
    sdb.section.findMany({
      where: { classId: cls.id, isActive: true },
      orderBy: [{ shift: "asc" }, { version: "asc" }, { name: "asc" }],
      select: { id: true, name: true, version: true, shift: true, groupId: true, group: { select: { nameBn: true, nameEn: true } } },
    }),
    sdb.classSubject.findMany({
      where: { classId: cls.id, subject: { isActive: true } },
      orderBy: [{ sortOrder: "asc" }, { subject: { code: "asc" } }],
      select: { groupId: true, subject: { select: { id: true, code: true, nameBn: true, nameEn: true } } },
    }),
    sdb.staff.findMany({
      orderBy: [{ nameEn: "asc" }],
      select: { id: true, nameBn: true, nameEn: true, designation: true, isActive: true, user: { select: { isActive: true, roles: { select: { role: true } } } } },
    }),
    sdb.teacherSubjectAssignment.findMany({ where: { sessionId, section: { classId: cls.id } }, select: { sectionId: true, subjectId: true, staffId: true } }),
    // All class teachers of the session, to warn when one person has two sections.
    sdb.classTeacherAssignment.findMany({ where: { sessionId }, select: { sectionId: true, staffId: true, section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } } } }),
  ]);

  return {
    staff: staff.map(({ user, ...s }) => ({
      ...s,
      hasLogin: !!user?.isActive,
      // Without TEACHER / CLASS_TEACHER the person can't use the assignment (marks, attendance).
      teaches: !!user?.roles.some((r) => TEACHING_ROLES.includes(r.role)),
      classTeacherRole: !!user?.roles.some((r) => r.role === "CLASS_TEACHER"),
    })),
    sections: sections.map((sec) => ({
      ...sec,
      classTeacherId: classTeachers.find((c) => c.sectionId === sec.id)?.staffId ?? null,
      subjects: subjectsOfSection(classSubjects, sec, cls.hasGroups).map((r) => ({
        ...r.subject,
        staffId: assigned.find((a) => a.sectionId === sec.id && a.subjectId === r.subject.id)?.staffId ?? null,
      })),
    })),
    classTeachers: classTeachers.map((c) => ({ sectionId: c.sectionId, staffId: c.staffId, section: c.section.name, class: c.section.class })),
  };
}
export type TeacherBoard = Awaited<ReturnType<typeof teacherBoard>>;

/** Load a section with its class and the subjects it studies (only active ones). */
async function loadSection(sdb: SchoolDb, sectionId: number) {
  const sec = await sdb.section.findUnique({
    where: { id: sectionId },
    select: { id: true, name: true, groupId: true, isActive: true, class: { select: { id: true, nameEn: true, level: true, hasGroups: true, isActive: true } } },
  });
  if (!sec || !sec.isActive || !sec.class.isActive) return null;
  const rows = await sdb.classSubject.findMany({
    where: { classId: sec.class.id, subject: { isActive: true } },
    select: { groupId: true, subject: { select: { id: true, code: true } } },
  });
  return { ...sec, subjects: subjectsOfSection(rows, sec, sec.class.hasGroups).map((r) => r.subject) };
}

export type SectionTeachersInput = {
  sessionId: number;
  sectionId: number;
  classTeacherId: number | null;
  /** subjectId → staffId (null = nobody). Subjects left out are not touched. */
  subjectTeachers: Record<number, number | null>;
};

/**
 * Save one section's class teacher and subject teachers for one session.
 * A teacher must be an active staff member — except one who already holds that
 * very slot, so switching someone off doesn't block saving the other rows.
 */
export async function saveSectionTeachers(sdb: SchoolDb, schoolId: number, input: SectionTeachersInput, actorId: number): Promise<Result<{ changed: boolean }>> {
  const sec = await loadSection(sdb, input.sectionId);
  if (!sec) return { ok: false, error: "section" };
  const session = await sdb.academicSession.findUnique({ where: { id: input.sessionId }, select: { id: true, name: true, type: true } });
  if (!session || session.type !== sessionTypeOf(sec.class.level)) return { ok: false, error: "session" };

  const subjectIds = Object.keys(input.subjectTeachers).map(Number);
  const codeOf = new Map(sec.subjects.map((s) => [s.id, s.code]));
  if (subjectIds.some((id) => !codeOf.has(id))) return { ok: false, error: "subject" };

  const [oldClassTeacher, oldSubjects] = await Promise.all([
    sdb.classTeacherAssignment.findFirst({ where: { sessionId: session.id, sectionId: sec.id }, select: { id: true, staffId: true } }),
    sdb.teacherSubjectAssignment.findMany({ where: { sessionId: session.id, sectionId: sec.id }, select: { id: true, subjectId: true, staffId: true } }),
  ]);

  // Every staff id mentioned, before and after, with its name (for the log) and whether it may be picked.
  const wantedIds = [input.classTeacherId, ...Object.values(input.subjectTeachers)].filter((x): x is number => x !== null);
  const oldIds = [oldClassTeacher?.staffId, ...oldSubjects.map((a) => a.staffId)].filter((x): x is number => x != null);
  const people = await sdb.staff.findMany({ where: { id: { in: [...new Set([...wantedIds, ...oldIds])] } }, select: { id: true, nameEn: true, isActive: true } });
  const person = new Map(people.map((p) => [p.id, p]));
  const allowed = (staffId: number | null, current: number | null | undefined) =>
    staffId === null || staffId === current || person.get(staffId)?.isActive === true;

  if (!allowed(input.classTeacherId, oldClassTeacher?.staffId)) return { ok: false, error: "staff" };
  for (const id of subjectIds) {
    if (!allowed(input.subjectTeachers[id], oldSubjects.find((a) => a.subjectId === id)?.staffId)) return { ok: false, error: "staff" };
  }

  // Readable log: "2026 · class teacher": "Rahima Khatun", "2026 · 101": "Karim" ...
  const nameOf = (id: number | null | undefined) => (id == null ? null : (person.get(id)?.nameEn ?? `#${id}`));
  const key = (k: string) => `${session.name} · ${k}`;
  const before: Record<string, unknown> = { [key("classTeacher")]: nameOf(oldClassTeacher?.staffId) };
  const after: Record<string, unknown> = { [key("classTeacher")]: nameOf(input.classTeacherId) };
  for (const id of subjectIds) {
    before[key(codeOf.get(id)!)] = nameOf(oldSubjects.find((a) => a.subjectId === id)?.staffId);
    after[key(codeOf.get(id)!)] = nameOf(input.subjectTeachers[id]);
  }

  let changed = false;
  await sdb.$transaction(async (tx) => {
    changed = await audit(tx, { schoolId, userId: actorId, action: "ASSIGN", entity: "Section", entityId: sec.id, before, after });
    if (!changed) return;

    const ct = input.classTeacherId;
    if (oldClassTeacher && ct === null) await tx.classTeacherAssignment.delete({ where: { id: oldClassTeacher.id } });
    else if (oldClassTeacher && ct !== oldClassTeacher.staffId) await tx.classTeacherAssignment.update({ where: { id: oldClassTeacher.id }, data: { staffId: ct! } });
    else if (!oldClassTeacher && ct !== null) await tx.classTeacherAssignment.create({ data: { sessionId: session.id, sectionId: sec.id, staffId: ct } });

    for (const subjectId of subjectIds) {
      const want = input.subjectTeachers[subjectId];
      const old = oldSubjects.find((a) => a.subjectId === subjectId);
      if (old && want === null) await tx.teacherSubjectAssignment.delete({ where: { id: old.id } });
      else if (old && want !== old.staffId) await tx.teacherSubjectAssignment.update({ where: { id: old.id }, data: { staffId: want! } });
      else if (!old && want !== null) await tx.teacherSubjectAssignment.create({ data: { sessionId: session.id, sectionId: sec.id, subjectId, staffId: want } });
    }
  });
  return { ok: true, changed };
}

/**
 * New year, same teachers: copy one class's assignments from an earlier session into
 * the empty slots of another. Filled slots, switched-off staff and subjects the section
 * no longer studies are skipped. Returns how many rows were copied.
 */
export async function copyTeachers(
  sdb: SchoolDb,
  schoolId: number,
  input: { classId: number; fromSessionId: number; toSessionId: number },
  actorId: number,
): Promise<Result<{ count: number }>> {
  const cls = await sdb.schoolClass.findUnique({ where: { id: input.classId }, select: { id: true, nameEn: true, level: true, isActive: true } });
  if (!cls || !cls.isActive) return { ok: false, error: "class" };
  const type = sessionTypeOf(cls.level);
  const [from, to] = await Promise.all(
    [input.fromSessionId, input.toSessionId].map((id) => sdb.academicSession.findUnique({ where: { id }, select: { id: true, name: true, type: true } })),
  );
  if (!from || !to || from.id === to.id || from.type !== type || to.type !== type) return { ok: false, error: "session" };

  const sections = await sdb.section.findMany({ where: { classId: cls.id, isActive: true }, select: { id: true } });
  const plans = await Promise.all(sections.map((s) => loadSection(sdb, s.id)));
  const studies = new Map(plans.filter((p) => p !== null).map((p) => [p.id, new Set(p.subjects.map((s) => s.id))]));
  const sectionIds = [...studies.keys()];
  const activeStaff = new Set((await sdb.staff.findMany({ where: { isActive: true }, select: { id: true } })).map((s) => s.id));

  const [srcCt, srcSub, dstCt, dstSub] = await Promise.all([
    sdb.classTeacherAssignment.findMany({ where: { sessionId: from.id, sectionId: { in: sectionIds } }, select: { sectionId: true, staffId: true } }),
    sdb.teacherSubjectAssignment.findMany({ where: { sessionId: from.id, sectionId: { in: sectionIds } }, select: { sectionId: true, subjectId: true, staffId: true } }),
    sdb.classTeacherAssignment.findMany({ where: { sessionId: to.id, sectionId: { in: sectionIds } }, select: { sectionId: true } }),
    sdb.teacherSubjectAssignment.findMany({ where: { sessionId: to.id, sectionId: { in: sectionIds } }, select: { sectionId: true, subjectId: true } }),
  ]);
  const ctRows = srcCt.filter((a) => activeStaff.has(a.staffId) && !dstCt.some((d) => d.sectionId === a.sectionId));
  const subRows = srcSub.filter(
    (a) => activeStaff.has(a.staffId) && studies.get(a.sectionId)!.has(a.subjectId) && !dstSub.some((d) => d.sectionId === a.sectionId && d.subjectId === a.subjectId),
  );
  const count = ctRows.length + subRows.length;
  if (count === 0) return { ok: true, count };

  await sdb.$transaction(async (tx) => {
    for (const a of ctRows) await tx.classTeacherAssignment.create({ data: { ...a, sessionId: to.id } });
    for (const a of subRows) await tx.teacherSubjectAssignment.create({ data: { ...a, sessionId: to.id } });
    await audit(tx, {
      schoolId, userId: actorId, action: "COPY", entity: "SchoolClass", entityId: cls.id,
      after: { teachersFrom: from.name, to: to.name, classTeachers: ctRows.length, subjectTeachers: subRows.length },
    });
  });
  return { ok: true, count };
}

/** What one staff member teaches in the current session(s) — for their staff profile. */
export async function teachingOf(sdb: SchoolDb, staffId: number) {
  const where = { staffId, session: { isCurrent: true } };
  const section = { select: { name: true, class: { select: { id: true, order: true, nameBn: true, nameEn: true } } } } as const;
  const [classTeacher, subjects] = await Promise.all([
    sdb.classTeacherAssignment.findMany({ where, select: { section } }),
    sdb.teacherSubjectAssignment.findMany({ where, select: { section, subject: { select: { code: true, nameBn: true, nameEn: true } } } }),
  ]);
  const byOrder = <T extends { section: { class: { order: number }; name: string } }>(a: T, b: T) =>
    a.section.class.order - b.section.class.order || a.section.name.localeCompare(b.section.name);
  return { classTeacher: classTeacher.sort(byOrder), subjects: subjects.sort((a, b) => byOrder(a, b) || a.subject.code.localeCompare(b.subject.code)) };
}

// ── From a CSV file ────────────────────────────────────────────────────

const loose = (a: string, b: string) => looseName(a) === looseName(b);

/**
 * What each line of a teachers CSV means here, and what it will do: fill an empty slot (new),
 * replace who has it now (change), nothing (same), or why it can't (error). A slot is a
 * section's class teacher or one subject (paper) of it, in one session.
 */
export async function planTeacherImport(sdb: SchoolDb, lines: TeacherLine[]) {
  const [classes, sections, sessions, subjects, classSubjects, staff] = await Promise.all([
    sdb.schoolClass.findMany({ where: { isActive: true }, select: { id: true, nameBn: true, nameEn: true, level: true, hasGroups: true } }),
    sdb.section.findMany({ where: { isActive: true }, select: { id: true, classId: true, name: true, shift: true, version: true, groupId: true } }),
    sdb.academicSession.findMany({ select: { id: true, name: true, type: true, isCurrent: true } }),
    sdb.subject.findMany({ select: { id: true, code: true, nameBn: true, nameEn: true, isActive: true, isCombined: true, stage: true, papers: { orderBy: { id: "asc" }, select: { id: true } } } }),
    sdb.classSubject.findMany({ where: { subject: { isActive: true } }, select: { classId: true, groupId: true, subject: { select: { id: true } } } }),
    sdb.staff.findMany({ select: { id: true, nameBn: true, nameEn: true, designation: true, phone: true, isActive: true, user: { select: { roles: { select: { role: true } } } } } }),
  ]);
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const staffById = new Map(staff.map((s) => [s.id, s]));
  const studies = (sec: (typeof sections)[number], cls: (typeof classes)[number]) =>
    new Set(subjectsOfSection(classSubjects.filter((r) => r.classId === cls.id), sec, cls.hasGroups).map((r) => r.subject.id));

  // who holds each slot now, in the sessions the file touches
  const sessionIds = [...new Set(sessions.map((s) => s.id))];
  const [cts, subs] = await Promise.all([
    sdb.classTeacherAssignment.findMany({ where: { sessionId: { in: sessionIds } }, select: { sessionId: true, sectionId: true, staffId: true } }),
    sdb.teacherSubjectAssignment.findMany({ where: { sessionId: { in: sessionIds } }, select: { sessionId: true, sectionId: true, subjectId: true, staffId: true } }),
  ]);
  const holder = new Map<string, number>();
  for (const a of cts) holder.set(`${a.sessionId}:${a.sectionId}:ct`, a.staffId);
  for (const a of subs) holder.set(`${a.sessionId}:${a.sectionId}:${a.subjectId}`, a.staffId);
  const inFile = new Map<string, { line: number; staffId: number }>();

  return lines.map((l) => {
    const errors = [...l.errors];
    const warnings: string[] = [];
    const cls = l.className ? classes.find((c) => loose(c.nameBn, l.className) || loose(c.nameEn, l.className)) : undefined;
    if (l.className && !cls) errors.push("classUnknown");

    // the session: the one named, else the class's current one (school or college)
    const type = cls ? sessionTypeOf(cls.level) : null;
    const session = cls
      ? l.session
        ? sessions.find((s) => s.type === type && s.name.replace(/\s/g, "") === l.session.replace(/\s/g, ""))
        : sessions.find((s) => s.type === type && s.isCurrent)
      : undefined;
    if (cls && !session) errors.push(l.session ? "sessionUnknown" : "noCurrentSession");

    // the section: by name in the class; shift / version pick between two with the same name
    const named = cls && l.section ? sections.filter((s) => s.classId === cls.id && loose(s.name, l.section) && (!l.shift || s.shift === l.shift) && (!l.version || s.version === l.version)) : [];
    const section = named.length === 1 ? named[0] : undefined;
    if (cls && l.section && named.length === 0) errors.push("sectionUnknown");
    if (named.length > 1) errors.push("sectionAmbiguous");

    // the subject: a paper's code, or a two-paper subject's combined code (both papers)
    let subjectIds: number[] = [];
    let subject: (typeof subjects)[number] | undefined;
    if (!l.classTeacher && l.code) {
      // the code in the class's own stage (SSC 109 for Class Nine, HSC 109 for Class Eleven), else ALL
      const found = cls ? pickByCode(subjects, l.code, cls.level) : null;
      subject = found && found !== "wrongStage" ? found : undefined;
      if (found === "wrongStage") errors.push("subjectWrongStage");
      else if (!subject) {
        if (cls) errors.push("subjectUnknown"); // no class, no stage: the class's error says it
      } else if (!subject.isActive) errors.push("subjectOff");
      else subjectIds = subject.isCombined ? subject.papers.map((p) => p.id) : [subject.id];
      if (section && cls && subjectIds.length && subjectIds.some((id) => !studies(section, cls).has(id))) errors.push("notStudied");
    }

    // the teacher: by mobile number (sure), or by a name only one staff member has
    let teacher: (typeof staff)[number] | undefined;
    if (l.teacher && !l.errors.includes("phone")) {
      const found = l.phone ? staff.filter((s) => s.phone === l.phone) : staff.filter((s) => loose(s.nameEn, l.teacher) || (s.nameBn !== null && loose(s.nameBn, l.teacher)));
      const active = found.filter((s) => s.isActive);
      if (found.length === 0) errors.push("teacherUnknown");
      else if (active.length > 1 || (active.length === 0 && found.length > 1)) errors.push("teacherAmbiguous");
      else teacher = active[0] ?? found[0];
    }

    const shown = {
      ...l, warnings,
      classLabel: cls ? { nameBn: cls.nameBn, nameEn: cls.nameEn } : null,
      sectionLabel: section ? { name: section.name, shift: section.shift, version: section.version } : null,
      sessionName: session?.name ?? null,
      subjectLabel: subject ? { code: subject.code, nameBn: subject.nameBn, nameEn: subject.nameEn } : null,
      teacherLabel: teacher ? { nameBn: teacher.nameBn, nameEn: teacher.nameEn, designation: teacher.designation } : null,
      before: null as { nameBn: string | null; nameEn: string } | null,
    };
    if (errors.length || !cls || !session || !section || !teacher || (!l.classTeacher && subjectIds.length === 0)) {
      return { ...shown, errors, status: "error" as const, slots: [] as string[], staffId: null };
    }
    const slots = l.classTeacher ? [`${session.id}:${section.id}:ct`] : subjectIds.map((id) => `${session.id}:${section.id}:${id}`);
    // the same slot earlier in the file: the same teacher is fine, another is a clash
    const clash = slots.map((k) => inFile.get(k)).find((x) => x !== undefined);
    if (clash && clash.staffId !== teacher.id) return { ...shown, errors: [`dupInFile:${clash.line}`], status: "error" as const, slots: [] as string[], staffId: null };
    const holders = slots.map((k) => holder.get(k));
    const allSame = holders.every((h) => h === teacher.id);
    if (clash || allSame) return { ...shown, errors, status: "same" as const, slots: [] as string[], staffId: teacher.id };
    if (!teacher.isActive) return { ...shown, errors: ["staffOff"], status: "error" as const, slots: [] as string[], staffId: null };
    if (!teacher.user?.roles.some((r) => r.role === "TEACHER" || r.role === "CLASS_TEACHER")) warnings.push("noTeachingRole");
    for (const k of slots) inFile.set(k, { line: l.line, staffId: teacher.id });
    const old = holders.find((h) => h !== undefined && h !== teacher.id);
    const before = old !== undefined ? staffById.get(old) ?? null : null;
    return {
      ...shown, errors, before: before ? { nameBn: before.nameBn, nameEn: before.nameEn } : null,
      status: old !== undefined ? ("change" as const) : ("new" as const),
      slots, staffId: teacher.id,
      // for the log
      what: `${session.name} · ${cls.nameEn}-${section.name} · ${l.classTeacher ? "class teacher" : subjectById.get(subjectIds[0])!.code}`,
    };
  });
}
export type PlannedTeacherLine = Awaited<ReturnType<typeof planTeacherImport>>[number];

/** Fill and change the slots of the good lines, all or nothing; one audit line with each change. */
export async function importTeachers(sdb: SchoolDb, schoolId: number, lines: TeacherLine[], actorId: number) {
  const plan = await planTeacherImport(sdb, lines);
  const todo = plan.filter((l) => l.status === "new" || l.status === "change");
  if (todo.length === 0) return { saved: 0, plan };
  await sdb.$transaction(async (tx) => {
    for (const l of todo) {
      for (const slot of l.slots) {
        const [sessionId, sectionId, what] = slot.split(":");
        const ids = { sessionId: Number(sessionId), sectionId: Number(sectionId) };
        if (what === "ct") {
          const old = await tx.classTeacherAssignment.findFirst({ where: ids, select: { id: true } });
          if (old) await tx.classTeacherAssignment.update({ where: { id: old.id }, data: { staffId: l.staffId! } });
          else await tx.classTeacherAssignment.create({ data: { ...ids, staffId: l.staffId! } });
        } else {
          const subjectId = Number(what);
          const old = await tx.teacherSubjectAssignment.findFirst({ where: { ...ids, subjectId }, select: { id: true } });
          if (old) await tx.teacherSubjectAssignment.update({ where: { id: old.id }, data: { staffId: l.staffId! } });
          else await tx.teacherSubjectAssignment.create({ data: { ...ids, subjectId, staffId: l.staffId! } });
        }
      }
    }
    await tx.auditLog.create({
      data: {
        schoolId, userId: actorId, action: "IMPORT", entity: "TeacherAssignment", entityId: "csv",
        before: Object.fromEntries(todo.filter((l) => l.before).map((l) => [("what" in l ? l.what : "") as string, l.before!.nameEn])),
        after: Object.fromEntries(todo.map((l) => [("what" in l ? l.what : "") as string, l.teacherLabel!.nameEn])),
      },
    });
  }, { timeout: 60_000 });
  return { saved: todo.length, plan };
}
