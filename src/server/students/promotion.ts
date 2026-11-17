// Year-end promotion (ADMIN, US-3.6). Always called with `sdb`.
// One class of one session at a time:
//   setup     the class, what comes after it (services/promotion.ts: next / stageEnd / last),
//             the next sessions (promoted: the next session of the next class's kind; detained:
//             the next session of this class's kind), the final result if it is PUBLISHED
//             (otherwise everyone counts as passed — PRD decision), and every studying student
//             with a proposed action, section, group and roll
//   run       checks everything again, then in ONE transaction: a new enrollment in the next
//             session (electives kept where the new class offers them), the old enrollment
//             marked PROMOTED / DETAINED / GRADUATED (its marks, results and invoices untouched),
//             graduates' Student status GRADUATED and their login closed; one AuditLog row.
// A student who already has an enrollment in the next session is "done" and skipped.
import "server-only";
import type { EnrollmentStatus, Level } from "@prisma/client";
import { audit } from "@/server/audit";
import { sessionTypeOf } from "@/server/academic/teachers";
import type { SchoolDb } from "@/server/db/school-db";
import { isVisible } from "@/server/results/publish-time";
import { allowedActions, checkPlan, defaultAction, proposeRolls, type PromoAction, type RollMode, type Step } from "@/server/services/promotion";

type SessionRow = { id: number; name: string; type: "SCHOOL" | "COLLEGE"; startDate: Date };
const after = (sessions: SessionRow[], from: SessionRow, type: "SCHOOL" | "COLLEGE") =>
  sessions.filter((s) => s.type === type && s.startDate > from.startDate).sort((a, b) => +a.startDate - +b.startDate)[0] ?? null;

const SECTION = { id: true, name: true, groupId: true, capacity: true } as const;

/** Everything the wizard shows. null when the session or class isn't this school's. */
export async function promotionSetup(sdb: SchoolDb, sessionId: number, classId: number, mode: RollMode, now: Date) {
  const [sessions, classes] = await Promise.all([
    sdb.academicSession.findMany({ orderBy: { startDate: "asc" }, select: { id: true, name: true, type: true, startDate: true } }),
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true, order: true, hasGroups: true } }),
  ]);
  const from = sessions.find((s) => s.id === sessionId);
  const cls = classes.find((c) => c.id === classId);
  if (!from || !cls || sessionTypeOf(cls.level as Level) !== from.type) return null;
  const next = classes.find((c) => c.order > cls.order) ?? null;
  const step: Step = !next ? "last" : sessionTypeOf(next.level as Level) !== from.type ? "stageEnd" : "next";
  const promoteTo = next ? after(sessions, from, sessionTypeOf(next.level as Level)) : null;
  const detainTo = after(sessions, from, from.type);

  const [enrollments, batch, nextSections, ownSections, groups] = await Promise.all([
    sdb.enrollment.findMany({
      where: { sessionId, classId },
      orderBy: [{ section: { name: "asc" } }, { roll: "asc" }],
      select: {
        id: true, roll: true, status: true, groupId: true, optionalSubjectId: true, section: { select: { name: true } },
        electives: { select: { subjectId: true } },
        student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true, status: true, enrollments: { where: { sessionId: { in: [promoteTo?.id ?? 0, detainTo?.id ?? 0] } }, select: { sessionId: true } } } },
      },
    }),
    sdb.resultBatch.findFirst({ where: { sessionId, classId, kind: "FINAL" }, select: { id: true, status: true, publishedAt: true } }),
    next ? sdb.section.findMany({ where: { classId: next.id, isActive: true }, orderBy: { name: "asc" }, select: SECTION }) : [],
    sdb.section.findMany({ where: { classId: cls.id, isActive: true }, orderBy: { name: "asc" }, select: SECTION }),
    sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } }),
  ]);
  const visible = batch && isVisible(batch, now);
  const results = visible
    ? await sdb.result.findMany({ where: { batchId: batch.id }, select: { enrollmentId: true, isPassed: true, gpa: true, letterGrade: true, meritPosition: true, details: true } })
    : [];
  const resultOf = new Map(results.map((r) => [r.enrollmentId, r]));

  // Rolls already used next session (by students promoted earlier, admitted, or detained).
  const takenIn = async (sessionId: number | undefined, sectionIds: number[]) => {
    const rows = sessionId && sectionIds.length ? await sdb.enrollment.findMany({ where: { sessionId, sectionId: { in: sectionIds } }, select: { sectionId: true, roll: true } }) : [];
    return rows;
  };
  const [takenNext, takenOwn] = await Promise.all([takenIn(promoteTo?.id, nextSections.map((s) => s.id)), takenIn(detainTo?.id, ownSections.map((s) => s.id))]);
  const byName = (sections: { id: number; name: string }[], taken: { sectionId: number; roll: number }[]) =>
    new Map(sections.map((s) => [s.name, new Set(taken.filter((t) => t.sectionId === s.id).map((t) => t.roll))]));

  const studying = enrollments.filter((e) => e.status === "ACTIVE" && e.student.status === "ACTIVE" && e.student.enrollments.length === 0);
  // irregular board candidates sit the class's exams but aren't promoted (their board result is their next step)
  const done = enrollments.filter((e) => e.status !== "IRREGULAR").length - studying.length;
  // Promoted: the same section name in the new class (A → A), else the first one. Detained: their own section.
  const sectionFor = (action: PromoAction, oldSection: string) => {
    if (action === "GRADUATE") return null;
    const list = action === "PROMOTE" ? nextSections : ownSections;
    return list.find((s) => s.name === oldSection) ?? list[0] ?? null;
  };
  const rows = studying.map((e) => {
    const r = resultOf.get(e.id);
    const result = r ? { passed: r.isPassed, merit: r.meritPosition } : null;
    let action = defaultAction(result, step);
    if (action === "PROMOTE" && !promoteTo) action = step === "next" ? "PROMOTE" : "GRADUATE";
    return { e, r, result, action, section: sectionFor(action, e.section.name) };
  });
  const rolls = proposeRolls(
    rows.map((x) => ({ key: x.e.id, action: x.action, section: x.section?.name ?? "", oldSection: x.e.section.name, oldRoll: x.e.roll, merit: x.result?.merit ?? null })),
    mode,
    { promote: byName(nextSections, takenNext), detain: byName(ownSections, takenOwn) },
  );

  return {
    from: { id: from.id, name: from.name, type: from.type },
    cls, next, step, promoteTo, detainTo, mode,
    result: visible ? ("published" as const) : batch ? ("unpublished" as const) : ("none" as const),
    nextSections, ownSections, groups, done,
    actions: allowedActions(step),
    rows: rows.map((x) => ({
      enrollmentId: x.e.id, studentCode: x.e.student.studentCode, nameBn: x.e.student.nameBn, nameEn: x.e.student.nameEn,
      oldSection: x.e.section.name, oldRoll: x.e.roll, groupId: x.e.groupId,
      result: x.r ? { passed: x.r.isPassed, gpa: x.r.gpa.toNumber(), letter: x.r.letterGrade || "—", merit: x.r.meritPosition } : null,
      action: x.action, sectionId: x.section?.id ?? null, roll: rolls.get(x.e.id) ?? null,
    })),
  };
}
export type PromotionSetup = NonNullable<Awaited<ReturnType<typeof promotionSetup>>>;

export type PromotionRowInput = { enrollmentId: number; action: PromoAction; sectionId: number | null; groupId: number | null; roll: number | null };
export type RunResult =
  | { ok: true; promoted: number; detained: number; graduated: number }
  | { ok: false; error: string; rows?: Record<number, string> };

export async function runPromotion(sdb: SchoolDb, schoolId: number, sessionId: number, classId: number, input: PromotionRowInput[], actorId: number, now = new Date()): Promise<RunResult> {
  const setup = await promotionSetup(sdb, sessionId, classId, "section", now);
  if (!setup) return { ok: false, error: "class" };
  if (input.length === 0) return { ok: false, error: "nothing" };
  const pending = new Map(setup.rows.map((r) => [r.enrollmentId, r]));
  const errors: Record<number, string> = {};
  for (const r of input) {
    if (!pending.has(r.enrollmentId)) errors[r.enrollmentId] = "notPending"; // already done, left, or not this class
    else if (!setup.actions.includes(r.action)) errors[r.enrollmentId] = "action";
    else if (r.action === "PROMOTE" && (!setup.next || !setup.promoteTo)) errors[r.enrollmentId] = "noPromoteSession";
    else if (r.action === "DETAIN" && !setup.detainTo) errors[r.enrollmentId] = "noDetainSession";
  }
  for (const [k, v] of checkPlan(input.map((r) => ({ key: r.enrollmentId, action: r.action, sectionId: r.sectionId, roll: r.roll })))) errors[k] ??= v;

  // Sections and groups: the new class's (promoted) or this class's (detained), switched on.
  const sectionOf = (r: PromotionRowInput) => (r.action === "PROMOTE" ? setup.nextSections : setup.ownSections).find((s) => s.id === r.sectionId) ?? null;
  const classOf = (r: PromotionRowInput) => (r.action === "PROMOTE" ? setup.next! : setup.cls);
  const groupOf = new Map<number, number | null>();
  for (const r of input) {
    if (errors[r.enrollmentId] || r.action === "GRADUATE") continue;
    const s = sectionOf(r);
    if (!s) {
      errors[r.enrollmentId] = "section";
      continue;
    }
    if (!classOf(r).hasGroups) groupOf.set(r.enrollmentId, null);
    else {
      const g = s.groupId ?? r.groupId;
      if (g === null) errors[r.enrollmentId] = "groupRequired";
      else if (s.groupId !== null && r.groupId !== null && r.groupId !== s.groupId) errors[r.enrollmentId] = "groupNotSection";
      else if (!setup.groups.some((x) => x.id === g)) errors[r.enrollmentId] = "group";
      else groupOf.set(r.enrollmentId, g);
    }
  }

  // Rolls already used next session, and seats left.
  const target = (r: PromotionRowInput) => (r.action === "PROMOTE" ? setup.promoteTo!.id : setup.detainTo!.id);
  const placed = input.filter((r) => !errors[r.enrollmentId] && r.action !== "GRADUATE");
  const existing = placed.length
    ? await sdb.enrollment.findMany({
        where: { OR: [...new Set(placed.map((r) => `${target(r)}:${r.sectionId}`))].map((k) => ({ sessionId: Number(k.split(":")[0]), sectionId: Number(k.split(":")[1]) })) },
        select: { sessionId: true, sectionId: true, roll: true, status: true },
      })
    : [];
  for (const r of placed) if (existing.some((x) => x.sessionId === target(r) && x.sectionId === r.sectionId && x.roll === r.roll)) errors[r.enrollmentId] = "rollTaken";
  const incoming = new Map<string, number>();
  for (const r of placed) incoming.set(`${target(r)}:${r.sectionId}`, (incoming.get(`${target(r)}:${r.sectionId}`) ?? 0) + 1);
  for (const r of placed) {
    const s = sectionOf(r)!;
    const seated = existing.filter((x) => x.sessionId === target(r) && x.sectionId === s.id && x.status === "ACTIVE").length;
    if (s.capacity && seated + incoming.get(`${target(r)}:${s.id}`)! > s.capacity) errors[r.enrollmentId] ??= `full:${s.capacity}`;
  }
  if (Object.keys(errors).length) return { ok: false, error: "rows", rows: errors };

  // Electives (classes 9–12): keep the ones the new class offers this group.
  const old = await sdb.enrollment.findMany({
    where: { id: { in: input.map((r) => r.enrollmentId) } },
    select: { id: true, optionalSubjectId: true, electives: { select: { subject: { select: { id: true, paperOfId: true } } } }, student: { select: { id: true, studentCode: true, userId: true } } },
  });
  const offered = await sdb.classSubject.findMany({
    where: { classId: { in: [setup.cls.id, ...(setup.next ? [setup.next.id] : [])] }, type: "OPTIONAL" },
    select: { classId: true, groupId: true, subjectId: true, subject: { select: { paperOfId: true } } },
  });
  const keeps = (classId: number, groupId: number | null, subjectId: number) => offered.some((o) => o.classId === classId && o.subjectId === subjectId && (o.groupId === null || o.groupId === groupId));
  const keepsParent = (classId: number, groupId: number | null, parentId: number) => offered.some((o) => o.classId === classId && (o.groupId === null || o.groupId === groupId) && (o.subjectId === parentId || o.subject.paperOfId === parentId));

  const counts = { promoted: 0, detained: 0, graduated: 0 };
  const codes: Record<PromoAction, string[]> = { PROMOTE: [], DETAIN: [], GRADUATE: [] };
  await sdb.$transaction(async (tx) => {
    for (const r of input) {
      const o = old.find((x) => x.id === r.enrollmentId)!;
      codes[r.action].push(o.student.studentCode);
      const status: EnrollmentStatus = r.action === "PROMOTE" ? "PROMOTED" : r.action === "DETAIN" ? "DETAINED" : "GRADUATED";
      const n = await tx.enrollment.updateMany({ where: { id: r.enrollmentId, status: "ACTIVE" }, data: { status } });
      if (n.count !== 1) throw new Error("changed"); // someone else promoted them a moment ago
      if (r.action === "GRADUATE") {
        await tx.student.update({ where: { id: o.student.id }, data: { status: "GRADUATED" } });
        if (o.student.userId) await tx.user.update({ where: { id: o.student.userId }, data: { sessionVersion: { increment: 1 } } }); // closes their login
        counts.graduated++;
        continue;
      }
      const cls = classOf(r);
      const groupId = groupOf.get(r.enrollmentId) ?? null;
      const electives = o.electives.filter((x) => keeps(cls.id, groupId, x.subject.id)).map((x) => x.subject.id);
      const optional = o.optionalSubjectId && keepsParent(cls.id, groupId, o.optionalSubjectId) ? o.optionalSubjectId : null;
      await tx.enrollment.create({
        data: {
          schoolId, studentId: o.student.id, sessionId: target(r), classId: cls.id, sectionId: r.sectionId!, groupId, roll: r.roll!, optionalSubjectId: optional,
          electives: { create: electives.map((subjectId) => ({ schoolId, subjectId })) },
        },
      });
      if (r.action === "PROMOTE") counts.promoted++;
      else counts.detained++;
    }
    await audit(tx, {
      schoolId, userId: actorId, action: "PROMOTE", entity: "Promotion", entityId: `${setup.from.name} / ${setup.cls.nameEn}`,
      after: {
        to: setup.next ? `${setup.promoteTo?.name ?? "—"} / ${setup.next.nameEn}` : null, detainedIn: setup.detainTo?.name ?? null, result: setup.result,
        promoted: codes.PROMOTE.join(", ") || null, detained: codes.DETAIN.join(", ") || null, graduated: codes.GRADUATE.join(", ") || null,
      },
    });
  });
  return { ok: true, ...counts };
}
