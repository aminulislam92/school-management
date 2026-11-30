// Homework (T15.7), always through `sdb`. Who: the same people who write class plans for the
// section and subject (a teacher: their own this year; an admin: any taught one). Given from a
// class plan or on its own; one private file (a PDF or a picture); never deleted (CANCELLED).
// A new one tells the section's families (bell); cancelling takes that back.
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
  id: true, title: true, dueDate: true, status: true, fileKey: true, createdAt: true, sectionId: true, subjectId: true, lessonPlanId: true,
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
    select: listSelect,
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
export async function familyHomework(sdb: SchoolDb, sectionId: number, today: string) {
  return sdb.homework.findMany({
    where: { sectionId, status: "ACTIVE", dueDate: { gte: dateOnly(portalFrom(today)) } },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    select: { id: true, title: true, details: true, dueDate: true, fileKey: true, createdAt: true, subject: { select: { code: true, nameBn: true, nameEn: true } } },
  });
}
