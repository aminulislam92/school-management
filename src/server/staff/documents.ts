// A staff member's papers (T11.3): scans or photos of certificates, the NID, the appointment and MPO
// letters, the NTRCA certificate … Private files (never public): shown with signedFileUrl only after
// the page checked the user may see them. Uploaded through POST /api/files/upload (kind
// "staffDocument"); checked by their content (PDF, JPEG, PNG, WebP), photos made smaller. Always `sdb`.
import "server-only";
import { randomBytes } from "node:crypto";
import type { StaffDocKind } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { DOC_MAX_BYTES, sniffDoc } from "@/server/admission/admission-docs-schema";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import { STAFF_DOC_KINDS } from "./profile-schema";

/** Papers one staff member keeps at most. */
export const MAX_STAFF_DOCS = 30;

export type DocUploadError = "notFound" | "kind" | "title" | "empty" | "tooBig" | "type" | "tooMany";

export const listStaffDocuments = (sdb: SchoolDb, staffId: number) =>
  sdb.staffDocument.findMany({ where: { staffId }, orderBy: [{ kind: "asc" }, { id: "asc" }], select: { id: true, kind: true, title: true, fileKey: true, createdAt: true, uploadedBy: { select: { staff: { select: { nameBn: true, nameEn: true } }, email: true, phone: true } } } });

const cleanTitle = (s: string) => s.replace(/\s+/g, " ").trim();

export async function uploadStaffDocument(
  sdb: SchoolDb, schoolId: number, staffId: number, kind: string, rawTitle: string, file: Buffer, actorId: number,
): Promise<{ ok: true; key: string; id: number } | { ok: false; error: DocUploadError }> {
  if (!(STAFF_DOC_KINDS as readonly string[]).includes(kind)) return { ok: false, error: "kind" };
  const title = cleanTitle(rawTitle);
  if ([...title].length > 120) return { ok: false, error: "title" };
  const s = await sdb.staff.findUnique({ where: { id: staffId }, select: { id: true, nameEn: true, _count: { select: { documents: true } } } });
  if (!s) return { ok: false, error: "notFound" };
  if (s._count.documents >= MAX_STAFF_DOCS) return { ok: false, error: "tooMany" };
  if (file.length === 0) return { ok: false, error: "empty" };
  if (file.length > DOC_MAX_BYTES) return { ok: false, error: "tooBig" };
  const type = sniffDoc(file);
  if (!type) return { ok: false, error: "type" };
  let body = file;
  let ext = "pdf";
  if (type === "image") {
    const c = await cleanImage(file, "document");
    if (!c.ok) return { ok: false, error: c.error === "tooBig" ? "tooBig" : "type" };
    body = c.data;
    ext = c.ext;
  }
  const key = `schools/${schoolId}/staff/docs/${randomBytes(9).toString("hex")}.${ext}`;
  const store = getFileStore();
  await store.put(key, body);
  try {
    const row = await sdb.$transaction(async (tx) => {
      const d = await tx.staffDocument.create({ data: { schoolId, staffId, kind: kind as StaffDocKind, title: title || kind, fileKey: key, uploadedById: actorId }, select: { id: true } });
      await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "StaffDocument", entityId: d.id, after: { staff: s.nameEn, kind, title: title || null, file: type } });
      return d;
    });
    return { ok: true, key, id: row.id };
  } catch (e) {
    await store.delete(key).catch(() => {});
    throw e;
  }
}

export async function removeStaffDocument(sdb: SchoolDb, schoolId: number, staffId: number, docId: number, actorId: number): Promise<{ ok: boolean }> {
  const d = await sdb.staffDocument.findFirst({ where: { id: docId, staffId }, select: { id: true, kind: true, title: true, fileKey: true, staff: { select: { nameEn: true } } } });
  if (!d) return { ok: false };
  await sdb.$transaction(async (tx) => {
    await tx.staffDocument.delete({ where: { id: d.id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "StaffDocument", entityId: d.id, before: { staff: d.staff.nameEn, kind: d.kind, title: d.title } });
  });
  await getFileStore().delete(d.fileKey).catch(() => {}); // the row is gone: the file follows
  return { ok: true };
}
