// Subjects of one school (ADMIN). Always called with `sdb`.
import "server-only";
import { Prisma } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import type { MarksSplit } from "@/server/services/marks-split";
import { codesOf, type ImportLine } from "./subject-import-schema";
import { clashingStages, combinedCode, fitsLevel, paperNames, type EditSubjectInput, type NewSubjectInput, type SubjectStage } from "./subject-schema";

export * from "./subject-schema";

type Result = { ok: true } | { ok: false; error: string; field?: string };

const usage = { classSubjects: true, optionalFor: true, subjectTeachers: true, routinePeriods: true, examSubjects: true } as const;

/** Parents/single subjects in code order, each with its papers right after it. */
export async function listSubjects(sdb: SchoolDb) {
  const rows = await sdb.subject.findMany({
    orderBy: [{ stage: "asc" }, { code: "asc" }], // every class's first, then Play → Class 12
    select: { id: true, nameBn: true, nameEn: true, code: true, isCombined: true, paperOfId: true, religion: true, stage: true, isActive: true, _count: { select: usage } },
  });
  const flat = rows.map(({ _count, ...s }) => ({
    ...s,
    classes: _count.classSubjects,
    used: Object.values(_count).some((n) => n > 0),
  }));
  const top = flat.filter((s) => s.paperOfId === null);
  return top.flatMap((s) => {
    const papers = flat.filter((p) => p.paperOfId === s.id);
    // A combined subject counts as used when any of its papers is.
    const used = s.used || papers.some((p) => p.used);
    return [{ ...s, used, isPaper: false }, ...papers.map((p) => ({ ...p, used: p.used, isPaper: true }))];
  });
}
export type SubjectRow = Awaited<ReturnType<typeof listSubjects>>[number];

export function getSubject(sdb: SchoolDb, id: number) {
  return sdb.subject.findUnique({
    where: { id },
    select: { id: true, nameBn: true, nameEn: true, code: true, isCombined: true, paperOfId: true, religion: true, stage: true, isActive: true, oldSplit: true },
  });
}

/**
 * T8.8: the marks split an irregular candidate's school exam uses for this subject once it is no
 * longer in a class's setup (null = forget it: the split it last had in an exam, else 100 written).
 * Not for a two-paper subject itself — each paper has its own.
 */
export async function saveOldSplit(sdb: SchoolDb, schoolId: number, id: number, split: MarksSplit | null, actorId: number): Promise<{ ok: true; changed: boolean } | { ok: false; error: string }> {
  const s = await getSubject(sdb, id);
  if (!s || s.isCombined) return { ok: false, error: "notFound" };
  if (JSON.stringify(s.oldSplit ?? null) === JSON.stringify(split)) return { ok: true, changed: false };
  await sdb.$transaction(async (tx) => {
    await tx.subject.update({ where: { id }, data: { oldSplit: split ?? Prisma.DbNull } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Subject", entityId: `${id} ${s.code}`, before: { oldSplit: s.oldSplit ? JSON.stringify(s.oldSplit) : null }, after: { oldSplit: split ? JSON.stringify(split) : null } });
  });
  return { ok: true, changed: true };
}

/** Which of these codes another subject already has in a stage that clashes with `stage`. */
async function codesTaken(sdb: SchoolDb, codes: string[], stage: SubjectStage, exceptIds: number[] = []) {
  const rows = await sdb.subject.findMany({
    where: { code: { in: codes }, stage: { in: clashingStages(stage) }, ...(exceptIds.length ? { id: { notIn: exceptIds } } : {}) },
    select: { code: true },
  });
  return rows.map((r) => r.code);
}

export async function createSubject(sdb: SchoolDb, schoolId: number, input: NewSubjectInput, actorId: number): Promise<Result> {
  if (input.kind === "SINGLE") {
    if ((await codesTaken(sdb, [input.code], input.stage)).length) return { ok: false, error: "codeTaken", field: "code" };
    await sdb.$transaction(async (tx) => {
      const s = await tx.subject.create({ data: { schoolId, nameBn: input.nameBn, nameEn: input.nameEn, code: input.code, religion: input.religion, stage: input.stage } });
      await tx.auditLog.create({ data: { schoolId, userId: actorId, action: "CREATE", entity: "Subject", entityId: String(s.id), after: input } });
    });
    return { ok: true };
  }

  const codes = [input.code1, input.code2];
  const taken = await codesTaken(sdb, [...codes, combinedCode(codes)], input.stage);
  if (taken.length) return { ok: false, error: `codeTaken:${taken.join(", ")}`, field: taken.includes(input.code1) ? "code1" : "code2" };

  await sdb.$transaction(async (tx) => {
    const parent = await tx.subject.create({
      data: { schoolId, nameBn: input.nameBn, nameEn: input.nameEn, code: combinedCode(codes), isCombined: true, stage: input.stage },
    });
    const names = paperNames(input.nameBn, input.nameEn);
    for (const [i, c] of codes.entries()) {
      await tx.subject.create({ data: { schoolId, ...names[i], code: c, paperOfId: parent.id, stage: input.stage } });
    }
    await tx.auditLog.create({ data: { schoolId, userId: actorId, action: "CREATE", entity: "Subject", entityId: String(parent.id), after: input } });
  });
  return { ok: true };
}

/**
 * Rename / re-code one subject. A combined parent's code isn't typed: it
 * follows its papers ("101+102"). Religion only on single subjects.
 * The stage is changed on a single subject or a combined parent (its papers follow), only
 * while every class that has it fits the new stage and its codes are free there.
 */
export async function updateSubject(sdb: SchoolDb, schoolId: number, id: number, input: EditSubjectInput, actorId: number): Promise<Result> {
  const before = await getSubject(sdb, id);
  if (!before) return { ok: false, error: "notFound" };
  const code = before.isCombined ? before.code : (input.code ?? before.code);
  const stage = before.paperOfId ? before.stage : (input.stage ?? before.stage);
  const family = before.isCombined ? await sdb.subject.findMany({ where: { paperOfId: id }, select: { id: true, code: true } }) : [];
  const familyIds = [id, ...family.map((p) => p.id)];
  if (code !== before.code && (await codesTaken(sdb, [code], stage, familyIds)).length) return { ok: false, error: "codeTaken", field: "code" };
  if (stage !== before.stage) {
    const codes = [code, ...family.map((p) => p.code)];
    if ((await codesTaken(sdb, codes, stage, familyIds)).length) return { ok: false, error: "codeTakenInStage", field: "stage" };
    if (stage !== "ALL") {
      const levels = await sdb.classSubject.findMany({ where: { subjectId: { in: familyIds } }, select: { class: { select: { level: true } } } });
      if (levels.some((l) => !fitsLevel(stage, l.class.level))) return { ok: false, error: "stageUsedElsewhere", field: "stage" };
    }
  }
  const religion = before.isCombined || before.paperOfId ? null : (input.religion ?? null);

  await sdb.$transaction(async (tx) => {
    await tx.subject.update({ where: { id }, data: { nameBn: input.nameBn, nameEn: input.nameEn, code, religion, stage } });
    if (stage !== before.stage && family.length) await tx.subject.updateMany({ where: { paperOfId: id }, data: { stage } });
    // A paper's code changed → its parent's combined code follows.
    if (before.paperOfId && code !== before.code) {
      const papers = await tx.subject.findMany({ where: { paperOfId: before.paperOfId }, orderBy: { id: "asc" }, select: { code: true } });
      await tx.subject.update({ where: { id: before.paperOfId }, data: { code: combinedCode(papers.map((p) => p.code)) } });
    }
    await tx.auditLog.create({
      data: {
        schoolId, userId: actorId, action: "UPDATE", entity: "Subject", entityId: String(id),
        before: { nameBn: before.nameBn, nameEn: before.nameEn, code: before.code, religion: before.religion, stage: before.stage },
        after: { nameBn: input.nameBn, nameEn: input.nameEn, code, religion, stage },
      },
    });
  });
  return { ok: true };
}

/** The subject and, for a combined subject, its papers. */
const family = (rows: SubjectRow[], id: number) => rows.filter((r) => r.id === id || r.paperOfId === id);

/**
 * Switch off a subject the school no longer teaches (it stays in old results).
 * Not while a class still has it (remove it from the class first, T1.20).
 * A combined subject switches with its papers; a paper alone can't be switched.
 */
export async function setSubjectActive(sdb: SchoolDb, schoolId: number, id: number, active: boolean, actorId: number): Promise<Result> {
  const rows = await listSubjects(sdb);
  const row = rows.find((r) => r.id === id);
  if (!row) return { ok: false, error: "notFound" };
  if (row.isPaper) return { ok: false, error: "paperFollowsParent" };
  const group = family(rows, id);
  if (!active && group.some((r) => r.classes > 0)) return { ok: false, error: "subjectInClasses" };

  await sdb.$transaction([
    sdb.subject.updateMany({ where: { id: { in: group.map((r) => r.id) } }, data: { isActive: active } }),
    sdb.auditLog.create({ data: { schoolId, userId: actorId, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "Subject", entityId: String(id), after: { isActive: active } } }),
  ]);
  return { ok: true };
}

/** Delete a never-used subject (with its papers). A paper alone can't be deleted. */
export async function deleteSubject(sdb: SchoolDb, schoolId: number, id: number, actorId: number): Promise<Result> {
  const rows = await listSubjects(sdb);
  const row = rows.find((r) => r.id === id);
  if (!row) return { ok: false, error: "notFound" };
  if (row.isPaper) return { ok: false, error: "paperFollowsParent" };
  if (row.used) return { ok: false, error: "subjectUsed" };

  const group = family(rows, id);
  await sdb.$transaction([
    sdb.subject.deleteMany({ where: { paperOfId: id } }), // papers first: they point to the parent
    sdb.subject.delete({ where: { id } }),
    sdb.auditLog.create({
      data: { schoolId, userId: actorId, action: "DELETE", entity: "Subject", entityId: String(id), before: { names: group.map((r) => `${r.code} ${r.nameEn}`) } },
    }),
  ]);
  return { ok: true };
}

// ── Many at once, from a CSV file ──────────────────────────────────────

/** Each line of the file, as it will be saved: new, already here (skipped), or wrong (with why). */
export async function planSubjectImport(sdb: SchoolDb, lines: ImportLine[]) {
  const codes = lines.flatMap((l) => (l.input ? codesOf(l.input) : []));
  const existing = codes.length ? await sdb.subject.findMany({ where: { code: { in: codes } }, select: { code: true, stage: true } }) : [];
  return lines.map((l) => {
    if (!l.input) return { ...l, status: "error" as const, here: [] as string[], viaAll: false };
    const clash = clashingStages(l.input.stage);
    const here = codesOf(l.input).filter((c) => existing.some((e) => e.code === c && clash.includes(e.stage)));
    // taken by a subject for every class (ALL, e.g. one made before stages): this stage can't have
    // its own until that subject gets a stage — the page says so
    const viaAll = l.input.stage !== "ALL" && existing.some((e) => here.includes(e.code) && e.stage === "ALL");
    // the same code with the same names is simply already here; another subject's code is a clash
    return here.length ? { ...l, status: "exists" as const, here, viaAll } : { ...l, status: "new" as const, here, viaAll: false };
  });
}
export type PlannedLine = Awaited<ReturnType<typeof planSubjectImport>>[number];

/**
 * Save the new lines, all or nothing (one transaction), each as the one-at-a-time form would.
 * Lines already here and wrong lines are left out; the caller shows them.
 */
export async function importSubjects(sdb: SchoolDb, schoolId: number, lines: ImportLine[], actorId: number) {
  const plan = await planSubjectImport(sdb, lines);
  const fresh = plan.filter((l) => l.status === "new").map((l) => l.input!);
  if (fresh.length === 0) return { added: 0, plan };
  await sdb.$transaction(async (tx) => {
    for (const input of fresh) {
      if (input.kind === "SINGLE") {
        await tx.subject.create({ data: { schoolId, nameBn: input.nameBn, nameEn: input.nameEn, code: input.code, religion: input.religion, stage: input.stage } });
        continue;
      }
      const codes = [input.code1, input.code2];
      const parent = await tx.subject.create({ data: { schoolId, nameBn: input.nameBn, nameEn: input.nameEn, code: combinedCode(codes), isCombined: true, stage: input.stage } });
      const names = paperNames(input.nameBn, input.nameEn);
      for (const [i, c] of codes.entries()) await tx.subject.create({ data: { schoolId, ...names[i], code: c, paperOfId: parent.id, stage: input.stage } });
    }
    await tx.auditLog.create({
      data: { schoolId, userId: actorId, action: "IMPORT", entity: "Subject", entityId: "csv", after: { added: fresh.length, codes: fresh.map((i) => `${i.kind === "SINGLE" ? i.code : combinedCode([i.code1, i.code2])}${i.stage === "ALL" ? "" : ` (${i.stage})`}`).join(", ") } },
    });
  }, { timeout: 30_000 });
  return { added: fresh.length, plan };
}
