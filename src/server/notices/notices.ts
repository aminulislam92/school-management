// Notices (ADMIN, US-8.1, T5.12). Always `sdb`. A notice is written as a draft, can be edited,
// gets an optional PDF, and is then published (readers see it) — or taken back to a draft.
// Only a draft can be deleted (with its PDF). Every change is in the AuditLog.
import "server-only";
import { randomBytes } from "node:crypto";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { ATTACHMENT_MAX_BYTES, looksLikePdf, noticeWhere, type NoticeInput, type NoticeViewer } from "./notice-schema";
import { STAFF_ROLES } from "@/server/auth/permissions";
import { notify } from "@/server/notifications/notify";
import { notifyNoticeFamilies } from "@/server/notifications/portal-events";

export const NOTICE_PAGE_SIZE = 25;
const select = {
  id: true, title: true, body: true, audience: true, classId: true, sectionId: true, onWebsite: true, attachmentUrl: true, publishedAt: true, createdAt: true,
  class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } },
  createdBy: { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } },
} as const;

export async function listNotices(sdb: SchoolDb, status: "all" | "draft" | "published", page: number) {
  const where = status === "draft" ? { publishedAt: null } : status === "published" ? { publishedAt: { not: null } } : {};
  const [rows, total] = await Promise.all([
    sdb.notice.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * NOTICE_PAGE_SIZE, take: NOTICE_PAGE_SIZE, select }),
    sdb.notice.count({ where }),
  ]);
  return { rows, total, pages: Math.max(1, Math.ceil(total / NOTICE_PAGE_SIZE)) };
}

export const getNotice = (sdb: SchoolDb, id: number) => sdb.notice.findUnique({ where: { id }, select });

/** Classes with their sections, for the audience choice. */
export const noticeTargets = (sdb: SchoolDb) =>
  sdb.schoolClass.findMany({
    where: { isActive: true }, orderBy: { order: "asc" },
    select: { id: true, nameBn: true, nameEn: true, sections: { where: { isActive: true }, orderBy: [{ shift: "asc" }, { name: "asc" }], select: { id: true, name: true } } },
  });

type Result = { ok: true; id: number } | { ok: false; errors: Record<string, string> };

/** New (`id` null) or edit. The class / section is looked up through `sdb` (another school's id isn't found). */
export async function saveNotice(sdb: SchoolDb, schoolId: number, id: number | null, input: NoticeInput, actorId: number): Promise<Result> {
  if (input.classId && !(await sdb.schoolClass.findUnique({ where: { id: input.classId }, select: { id: true } }))) return { ok: false, errors: { classId: "classId" } };
  if (input.sectionId && !(await sdb.section.findUnique({ where: { id: input.sectionId }, select: { id: true } }))) return { ok: false, errors: { sectionId: "sectionId" } };
  const data = { title: input.title, body: input.body, audience: input.audience, classId: input.classId, sectionId: input.sectionId, onWebsite: input.onWebsite };
  if (id === null) {
    const n = await sdb.$transaction(async (tx) => {
      const n = await tx.notice.create({ data: { schoolId, ...data, createdById: actorId } });
      await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "Notice", entityId: n.id, after: { title: data.title, audience: data.audience, onWebsite: data.onWebsite } });
      return n;
    });
    return { ok: true, id: n.id };
  }
  const before = await sdb.notice.findUnique({ where: { id }, select: { title: true, body: true, audience: true, classId: true, sectionId: true, onWebsite: true } });
  if (!before) return { ok: false, errors: { form: "notFound" } };
  await sdb.$transaction(async (tx) => {
    await tx.notice.update({ where: { id }, data });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Notice", entityId: id, before, after: data });
  });
  return { ok: true, id };
}

/** Publish (readers see it from now) or take back to a draft. */
export async function setPublished(sdb: SchoolDb, schoolId: number, id: number, publish: boolean, actorId: number, now = new Date()) {
  const n = await sdb.notice.findUnique({ where: { id }, select: { publishedAt: true, title: true, audience: true, classId: true, sectionId: true } });
  if (!n) return { ok: false as const, error: "notFound" };
  if (!!n.publishedAt === publish) return { ok: true as const };
  await sdb.$transaction(async (tx) => {
    await tx.notice.update({ where: { id }, data: { publishedAt: publish ? now : null } });
    await audit(tx, { schoolId, userId: actorId, action: publish ? "PUBLISH" : "UNPUBLISH", entity: "Notice", entityId: id, after: { title: n.title } });
    // T14.3: a notice for everyone or for staff → the staff (once, even if published again)
    if (publish && (n.audience === "ALL" || n.audience === "STAFF")) {
      await notify(tx, { schoolId, to: { roles: STAFF_ROLES, except: actorId }, kind: "notice.published", params: { title: n.title }, link: "/admin", refKey: `notice:${id}` });
    }
    // T14.4: one for families → the students it is for (studying this session) and their guardians
    if (publish) await notifyNoticeFamilies(tx, schoolId, { id, title: n.title, audience: n.audience, classId: n.classId, sectionId: n.sectionId }, actorId);
  });
  return { ok: true as const };
}

/** Only a draft; its PDF goes too. */
export async function deleteNotice(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const n = await sdb.notice.findUnique({ where: { id }, select: { publishedAt: true, title: true, attachmentUrl: true } });
  if (!n) return { ok: false as const, error: "notFound" };
  if (n.publishedAt) return { ok: false as const, error: "published" };
  await sdb.$transaction(async (tx) => {
    await tx.notice.delete({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "Notice", entityId: id, before: { title: n.title } });
  });
  if (n.attachmentUrl) await getFileStore().delete(n.attachmentUrl).catch(() => {});
  return { ok: true as const };
}

/** Attach (or replace) the notice's PDF. Stored privately: shown only with a signed link to those who may read it. */
export async function setAttachment(sdb: SchoolDb, schoolId: number, id: number, file: Buffer, actorId: number): Promise<{ ok: true; key: string } | { ok: false; error: string }> {
  if (file.length > ATTACHMENT_MAX_BYTES) return { ok: false, error: "tooBig" };
  if (!looksLikePdf(file)) return { ok: false, error: "notPdf" };
  const n = await sdb.notice.findUnique({ where: { id }, select: { attachmentUrl: true } });
  if (!n) return { ok: false, error: "notFound" };
  const store = getFileStore();
  const key = `schools/${schoolId}/notices/${id}-${randomBytes(6).toString("hex")}.pdf`;
  await store.put(key, file);
  try {
    await sdb.$transaction(async (tx) => {
      await tx.notice.update({ where: { id }, data: { attachmentUrl: key } });
      await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Notice", entityId: id, before: { attachment: n.attachmentUrl }, after: { attachment: key } });
    });
  } catch (e) {
    await store.delete(key).catch(() => {});
    throw e;
  }
  if (n.attachmentUrl) await store.delete(n.attachmentUrl).catch(() => {});
  return { ok: true, key };
}

export async function removeAttachment(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const n = await sdb.notice.findUnique({ where: { id }, select: { attachmentUrl: true } });
  if (!n?.attachmentUrl) return;
  await sdb.$transaction(async (tx) => {
    await tx.notice.update({ where: { id }, data: { attachmentUrl: null } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Notice", entityId: id, before: { attachment: n.attachmentUrl }, after: { attachment: null } });
  });
  await getFileStore().delete(n.attachmentUrl).catch(() => {});
}

/** The newest published notices this viewer may read (dashboard, portal). */
export const noticesFor = (sdb: SchoolDb, viewer: NoticeViewer, take = 5) =>
  sdb.notice.findMany({ where: noticeWhere(viewer), orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take, select: { id: true, title: true, body: true, publishedAt: true, attachmentUrl: true, audience: true } });
