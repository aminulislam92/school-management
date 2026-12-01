// Homework (T15.7), always through `sdb`. Who: the same people who write class plans for the
// section and subject (a teacher: their own this year; an admin: any taught one). Given from a
// class plan or on its own; one private file (a PDF or a picture); never deleted (CANCELLED).
// A new one tells the section's families (bell); cancelling takes that back. T15.8: the teacher
// ticks who handed it in (one row per student once checked); families see their child's.
import "server-only";
import { randomBytes } from "node:crypto";
import { DOC_MAX_BYTES, sniffDoc } from "@/server/admission/admission-docs-schema";
import { dateOnly } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { homeworkRef, notifyHomework } from "@/server/notifications/portal-events";
import { type HomeworkInput, portalFrom } from "@/server/services/homework";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import { slotFor, writableSlots, type Writer } from "./lesson-plans";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });

const listSelect = {
  id: true, title: true, dueDate: true, status: true, fileKey: true, createdAt: true, sectionId: true, subjectId: true, lessonPlanId: true, sessionId: true,
  section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } },
  subject: { select: { code: true, nameBn: true, nameEn: true } },
} as const;

/** This person's homework (a teacher: their own pairs this year), newest due date first. */
export async function homeworkList(sdb: SchoolDb, user: Writer, take = 100) {
  const slots = await writableSlots(sdb, user);
  if (slots.length === 0) return [];
  const admin = user.roles.includes("ADMIN");
  return sdb.homework.findMany({
    where: admin ? {} : { OR: slots.map((s) => ({ sectionId: s.sectionId, subjectId: s.subjectId })) },
    orderBy: [{ dueDate: "desc" }, { id: "desc" }],
    take,
    select: { ...listSelect, checks: { select: { done: true } } },
  });
}

/** One homework, if this person may change it. */
export async function getHomework(sdb: SchoolDb, user: Writer, id: number) {
  const h = await sdb.homework.findFirst({ where: { id }, select: { ...listSelect, details: true } });
  if (!h || !(await slotFor(sdb, user, h.sectionId, h.subjectId))) return null;
  return h;
}

/** Give homework; families of the section are told. A class plan of the same pair may be named as its source. */
export async function createHomework(sdb: SchoolDb, schoolId: number, user: Writer, input: HomeworkInput, lessonPlanId: number | null = null): Promise<Result<{ id: number }>> {
  const sessionId = await slotFor(sdb, user, input.sectionId, input.subjectId);
  if (!sessionId) return fail("notYours");
  const plan = lessonPlanId ? await sdb.lessonPlan.findFirst({ where: { id: lessonPlanId, sectionId: input.sectionId, subjectId: input.subjectId }, select: { id: true } }) : null;
  const subject = await sdb.subject.findFirstOrThrow({ where: { id: input.subjectId }, select: { nameBn: true, nameEn: true } });
  const id = await sdb.$transaction(async (tx) => {
    const h = await tx.homework.create({
      data: { schoolId, sessionId, sectionId: input.sectionId, subjectId: input.subjectId, lessonPlanId: plan?.id ?? null, title: input.title, details: input.details, dueDate: dateOnly(input.dueDate), createdById: user.id },
      select: { id: true },
    });
    await notifyHomework(tx, schoolId, { id: h.id, sectionId: input.sectionId, subject: subject.nameBn || subject.nameEn, title: input.title }, user.id);
    return h.id;
  });
  return { ok: true, id };
}

/** Change the title, details or due date (the section and subject stay). */
export async function updateHomework(sdb: SchoolDb, user: Writer, id: number, input: Pick<HomeworkInput, "title" | "details" | "dueDate">): Promise<Result> {
  const h = await getHomework(sdb, user, id);
  if (!h) return fail("notFound");
  if (h.status !== "ACTIVE") return fail("cancelled");
  await sdb.homework.update({ where: { id }, data: { title: input.title, details: input.details, dueDate: dateOnly(input.dueDate) } });
  return { ok: true };
}

/** Take it back: off the portal, and its notifications go. */
export async function cancelHomework(sdb: SchoolDb, user: Writer, id: number): Promise<Result> {
  const h = await getHomework(sdb, user, id);
  if (!h) return fail("notFound");
  await sdb.$transaction(async (tx) => {
    await tx.homework.update({ where: { id }, data: { status: "CANCELLED" } });
    await tx.notification.deleteMany({ where: { refKey: homeworkRef(id) } });
  });
  return { ok: true };
}

/** The homework's file (a PDF, or a picture made small): replaces the old one. */
export async function setHomeworkFile(sdb: SchoolDb, schoolId: number, user: Writer, id: number, file: Buffer): Promise<Result<{ key: string }>> {
  const h = await getHomework(sdb, user, id);
  if (!h) return fail("notFound");
  if (h.status !== "ACTIVE") return fail("cancelled");
  if (file.length === 0) return fail("empty");
  if (file.length > DOC_MAX_BYTES) return fail("tooBig");
  const type = sniffDoc(file);
  if (!type) return fail("type");
  let body = file;
  let ext = "pdf";
  if (type === "image") {
    const c = await cleanImage(file, "document");
    if (!c.ok) return fail(c.error === "tooBig" ? "tooBig" : "type");
    body = c.data;
    ext = c.ext;
  }
  const key = `schools/${schoolId}/homework/${id}-${randomBytes(6).toString("hex")}.${ext}`;
  const store = getFileStore();
  await store.put(key, body);
  try {
    await sdb.homework.update({ where: { id }, data: { fileKey: key } });
  } catch (e) {
    await store.delete(key).catch(() => {});
    throw e;
  }
  if (h.fileKey) await store.delete(h.fileKey).catch(() => {});
  return { ok: true, key };
}

export async function removeHomeworkFile(sdb: SchoolDb, user: Writer, id: number): Promise<Result> {
  const h = await getHomework(sdb, user, id);
  if (!h) return fail("notFound");
  if (!h.fileKey) return { ok: true };
  await sdb.homework.update({ where: { id }, data: { fileKey: null } });
  await getFileStore().delete(h.fileKey).catch(() => {});
  return { ok: true };
}

/** A section's homework for families: given, due from two weeks ago on, soonest first. */
export async function familyHomework(sdb: SchoolDb, sectionId: number, today: string, enrollmentId: number | null = null) {
  const rows = await sdb.homework.findMany({
    where: { sectionId, status: "ACTIVE", dueDate: { gte: dateOnly(portalFrom(today)) } },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    select: {
      id: true, title: true, details: true, dueDate: true, fileKey: true, createdAt: true, subject: { select: { code: true, nameBn: true, nameEn: true } },
      checks: { where: { enrollmentId: enrollmentId ?? -1 }, select: { done: true } },
    },
  });
  // the child's own tick: true / false, or null while the teacher hasn't checked
  return rows.map(({ checks, ...h }) => ({ ...h, handedIn: checks[0]?.done ?? null }));
}

// ── T15.8 who handed it in ──────────────────────────────────────────────

/** The section's studying students (the homework's year), by roll, with the tick when checked. */
export async function homeworkRoster(sdb: SchoolDb, h: { id: number; sectionId: number; sessionId: number }) {
  const [students, checks] = await Promise.all([
    sdb.enrollment.findMany({ where: { sectionId: h.sectionId, sessionId: h.sessionId, status: "ACTIVE" }, orderBy: { roll: "asc" }, select: { id: true, roll: true, student: { select: { nameBn: true, nameEn: true, studentCode: true } } } }),
    sdb.homeworkCheck.findMany({ where: { homeworkId: h.id }, select: { enrollmentId: true, done: true } }),
  ]);
  const tick = new Map(checks.map((c) => [c.enrollmentId, c.done]));
  return students.map((e) => ({ enrollmentId: e.id, roll: e.roll, student: e.student, done: tick.get(e.id) ?? null }));
}

/** Save the ticks: every studying student of the section gets a row, handed in or not. */
export async function saveHomeworkChecks(sdb: SchoolDb, schoolId: number, user: Writer, id: number, doneIds: readonly number[]): Promise<Result<{ done: number; of: number }>> {
  const h = await getHomework(sdb, user, id);
  if (!h) return fail("notFound");
  if (h.status !== "ACTIVE") return fail("cancelled");
  const roster = await homeworkRoster(sdb, h);
  const done = new Set(doneIds);
  await sdb.$transaction(async (tx) => {
    await tx.homeworkCheck.deleteMany({ where: { homeworkId: id } });
    await tx.homeworkCheck.createMany({ data: roster.map((r) => ({ schoolId, homeworkId: id, enrollmentId: r.enrollmentId, done: done.has(r.enrollmentId), checkedById: user.id })) });
  });
  return { ok: true, done: roster.filter((r) => done.has(r.enrollmentId)).length, of: roster.length };
}
