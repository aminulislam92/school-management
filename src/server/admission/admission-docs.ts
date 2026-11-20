// The papers of an admission application (T10.4). Always `sdb`. Rules: admission-docs-schema.ts.
//   saveSeatDocs     the circular page: which papers each class asks for, optional or required
//   applicationDocs  one application's papers: asked, uploaded (private file), original seen
//   uploadDoc        the parent, from their copy (no login; the token is the key): a photo or
//                    scan (cleaned and made smaller) or a PDF; a new one replaces the old
//   saveDocChecks    the office ticks the originals it has seen (audited)
//   docsNotSeen      the required papers not yet seen — the child can't be admitted until they are
import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import { askedKinds, docsFor, DOC_MAX_BYTES, readSeatDocs, requiredNotSeen, sniffDoc, type DocKind, type SeatDocs } from "./admission-docs-schema";

type Result = { ok: true } | { ok: false; error: string };

/** The parent may upload while the application is still alive. */
const UPLOAD_STATUSES = ["SUBMITTED", "PAID", "SELECTED", "WAITING"];

export async function saveSeatDocs(sdb: SchoolDb, schoolId: number, circularId: number, docs: Map<number, SeatDocs>, actorId: number): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
  const seats = await sdb.admissionSeat.findMany({ where: { circularId }, select: { id: true, docs: true, class: { select: { nameEn: true } } } });
  if (!seats.length) return { ok: false, error: "notFound" };
  let changed = 0;
  await sdb.$transaction(async (tx) => {
    for (const s of seats) {
      const next = docs.get(s.id) ?? {};
      const was = readSeatDocs(s.docs);
      if (JSON.stringify(was) === JSON.stringify(next)) continue;
      await tx.admissionSeat.update({ where: { id: s.id }, data: { docs: next as Prisma.InputJsonValue } });
      await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionSeat", entityId: s.id, before: { class: s.class.nameEn, docs: JSON.stringify(was) }, after: { class: s.class.nameEn, docs: JSON.stringify(next) } });
      changed++;
    }
  });
  return { ok: true, changed };
}

export async function applicationDocs(sdb: SchoolDb, applicationId: number) {
  const a = await sdb.admissionApplication.findUnique({
    where: { id: applicationId },
    select: {
      status: true, quota: true, quotaRefused: true, seat: { select: { docs: true } },
      documents: { select: { kind: true, fileKey: true, uploadedAt: true, seenAt: true, seenBy: { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } } } },
    },
  });
  if (!a) return null;
  const docs = docsFor(readSeatDocs(a.seat.docs), a);
  return {
    status: a.status,
    canUpload: UPLOAD_STATUSES.includes(a.status),
    rows: askedKinds(docs).map((kind) => {
      const d = a.documents.find((x) => x.kind === kind);
      return { kind, need: docs[kind]!, fileKey: d?.fileKey ?? null, uploadedAt: d?.uploadedAt ?? null, seenAt: d?.seenAt ?? null, seenBy: d?.seenBy ?? null };
    }),
    notSeen: requiredNotSeen(docs, a.documents),
  };
}
export type ApplicationDocs = NonNullable<Awaited<ReturnType<typeof applicationDocs>>>;

/** The required papers whose original the office hasn't seen ([] = may be admitted). */
export async function docsNotSeen(sdb: SchoolDb, applicationId: number): Promise<DocKind[]> {
  const d = await applicationDocs(sdb, applicationId);
  return d?.notSeen ?? [];
}

export type UploadError = "notFound" | "closed" | "kind" | "tooBig" | "type" | "empty";

/** The parent's upload of one paper, by the token of their copy. */
export async function uploadDoc(sdb: SchoolDb, schoolId: number, token: string, kind: string, file: Buffer, now = new Date()): Promise<{ ok: true } | { ok: false; error: UploadError }> {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return { ok: false, error: "notFound" };
  const a = await sdb.admissionApplication.findUnique({ where: { token }, select: { id: true, appNo: true, status: true, quota: true, quotaRefused: true, seat: { select: { docs: true } }, documents: { select: { kind: true, fileKey: true } } } });
  if (!a) return { ok: false, error: "notFound" };
  if (!UPLOAD_STATUSES.includes(a.status)) return { ok: false, error: "closed" };
  if (!askedKinds(docsFor(readSeatDocs(a.seat.docs), a)).includes(kind as DocKind)) return { ok: false, error: "kind" };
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
  const key = `schools/${schoolId}/applications/docs/${randomBytes(9).toString("hex")}.${ext}`;
  const store = getFileStore();
  await store.put(key, body);
  const old = a.documents.find((d) => d.kind === kind)?.fileKey ?? null;
  try {
    await sdb.$transaction(async (tx) => {
      await tx.admissionDocument.upsert({
        where: { applicationId_kind: { applicationId: a.id, kind: kind as DocKind } },
        create: { schoolId, applicationId: a.id, kind: kind as DocKind, fileKey: key, uploadedAt: now },
        update: { fileKey: key, uploadedAt: now },
      });
      await audit(tx, { schoolId, userId: null, action: old ? "UPDATE" : "CREATE", entity: "AdmissionDocument", entityId: `${a.appNo} ${kind}`, after: { app: a.appNo, kind, file: type, by: "parent" } });
    });
  } catch (e) {
    await store.delete(key).catch(() => {});
    throw e;
  }
  if (old) await store.delete(old).catch(() => {}); // the new one replaces it
  return { ok: true };
}

/** The office's ticks: `seen` = the kinds whose original it has seen now (the others are unticked). */
export async function saveDocChecks(sdb: SchoolDb, schoolId: number, applicationId: number, seen: readonly string[], actorId: number, now = new Date()): Promise<Result & { changed?: number }> {
  const a = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: { id: true, appNo: true, quota: true, quotaRefused: true, seat: { select: { docs: true } }, documents: { select: { kind: true, seenAt: true } } } });
  if (!a) return { ok: false, error: "notFound" };
  const asked = askedKinds(docsFor(readSeatDocs(a.seat.docs), a));
  const before: Record<string, string> = {};
  const after: Record<string, string> = {};
  const changes: { kind: DocKind; on: boolean }[] = [];
  for (const kind of asked) {
    const was = !!a.documents.find((d) => d.kind === kind)?.seenAt;
    const on = seen.includes(kind);
    if (was === on) continue;
    changes.push({ kind, on });
    before[kind] = was ? "seen" : "not seen";
    after[kind] = on ? "seen" : "not seen";
  }
  if (!changes.length) return { ok: true, changed: 0 };
  await sdb.$transaction(async (tx) => {
    for (const c of changes) {
      const data = c.on ? { seenAt: now, seenById: actorId } : { seenAt: null, seenById: null };
      await tx.admissionDocument.upsert({
        where: { applicationId_kind: { applicationId: a.id, kind: c.kind } },
        create: { schoolId, applicationId: a.id, kind: c.kind, ...data },
        update: data,
      });
    }
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionDocument", entityId: `${a.appNo} originals`, before, after });
  });
  return { ok: true, changed: changes.length };
}
