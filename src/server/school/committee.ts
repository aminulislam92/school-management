// The managing committee / governing body on the school's website (T6.8): members in the school's
// order, each with a post, an optional photo (public: written for the website) and a phone number
// shown only when ticked; their window on the website also shows the qualification and occupation,
// and both addresses only when ticked. Every change is audited.
import "server-only";
import { randomBytes } from "node:crypto";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import { MAX_MEMBERS, type MemberInput } from "./committee-schema";

const select = {
  id: true, name: true, post: true, phone: true, showPhone: true, photoUrl: true,
  qualification: true, occupation: true, presentAddress: true, permanentAddress: true, showAddress: true,
} as const;
const order = [{ sortOrder: "asc" as const }, { id: "asc" as const }];

export function listMembers(sdb: SchoolDb) {
  return sdb.committeeMember.findMany({ orderBy: order, select });
}

/** For visitors: the phone number only where ticked. */
export async function publicCommittee(sdb: SchoolDb) {
  const [rows, site] = await Promise.all([listMembers(sdb), sdb.schoolWebsite.findFirst({ select: { committeeTitle: true } })]);
  return {
    title: site?.committeeTitle ?? null,
    members: rows.map((m) => ({
      id: m.id, name: m.name, post: m.post, photo: m.photoUrl, phone: m.showPhone ? m.phone : null,
      qualification: m.qualification, occupation: m.occupation,
      presentAddress: m.showAddress ? m.presentAddress : null, permanentAddress: m.showAddress ? m.permanentAddress : null,
    })),
  };
}
export type PublicCommittee = Awaited<ReturnType<typeof publicCommittee>>;

export async function addMember(sdb: SchoolDb, schoolId: number, input: MemberInput, actorId: number): Promise<{ ok: true; id: number } | { ok: false; error: "tooMany" }> {
  return sdb.$transaction(async (tx) => {
    if ((await tx.committeeMember.count()) >= MAX_MEMBERS) return { ok: false as const, error: "tooMany" as const };
    const last = await tx.committeeMember.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const m = await tx.committeeMember.create({ data: { schoolId, ...input, sortOrder: (last?.sortOrder ?? -1) + 1 } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "CommitteeMember", entityId: m.id, after: input });
    return { ok: true as const, id: m.id };
  });
}

export async function updateMember(sdb: SchoolDb, schoolId: number, id: number, input: MemberInput, actorId: number) {
  const before = await sdb.committeeMember.findFirst({ where: { id }, select });
  if (!before) return { ok: false as const };
  await sdb.$transaction(async (tx) => {
    await tx.committeeMember.updateMany({ where: { id }, data: input });
    const was = {
      name: before.name, post: before.post, phone: before.phone, showPhone: before.showPhone, qualification: before.qualification,
      occupation: before.occupation, presentAddress: before.presentAddress, permanentAddress: before.permanentAddress, showAddress: before.showAddress,
    };
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "CommitteeMember", entityId: id, before: was, after: input });
  });
  return { ok: true as const };
}

export async function removeMember(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const m = await sdb.committeeMember.findFirst({ where: { id }, select });
  if (!m) return;
  await sdb.$transaction(async (tx) => {
    await tx.committeeMember.deleteMany({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "CommitteeMember", entityId: id, before: { name: m.name, post: m.post } });
  });
  if (m.photoUrl) await getFileStore().delete(m.photoUrl).catch(() => {});
}

/** One place up (-1) or down (1); the order is written out again as 0, 1, 2 … */
export async function moveMember(sdb: SchoolDb, schoolId: number, id: number, step: -1 | 1, actorId: number) {
  const rows = await listMembers(sdb);
  const at = rows.findIndex((x) => x.id === id);
  const to = at + step;
  if (at < 0 || to < 0 || to >= rows.length) return;
  [rows[at], rows[to]] = [rows[to], rows[at]];
  await sdb.$transaction(async (tx) => {
    for (const [i, x] of rows.entries()) await tx.committeeMember.updateMany({ where: { id: x.id }, data: { sortOrder: i } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "CommitteeMember", entityId: id, before: { position: at + 1 }, after: { position: to + 1 } });
  });
}

/** A member's photo: cut to 3:4, public; the old one removed. */
export async function setMemberPhoto(sdb: SchoolDb, schoolId: number, id: number, upload: Buffer, actorId: number): Promise<{ ok: true; key: string } | { ok: false; error: "tooBig" | "notImage" | "notFound" }> {
  const m = await sdb.committeeMember.findFirst({ where: { id }, select });
  if (!m) return { ok: false, error: "notFound" };
  const cleaned = await cleanImage(upload, "photo");
  if (!cleaned.ok) return cleaned;
  const store = getFileStore();
  const key = `schools/${schoolId}/site-member-${randomBytes(6).toString("hex")}.${cleaned.ext}`; // "site-": public
  await store.put(key, cleaned.data);
  await sdb.$transaction(async (tx) => {
    await tx.committeeMember.updateMany({ where: { id }, data: { photoUrl: key } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "CommitteeMember", entityId: id, before: { photoUrl: m.photoUrl }, after: { photoUrl: key } });
  });
  if (m.photoUrl) await store.delete(m.photoUrl).catch(() => {});
  return { ok: true, key };
}

export async function removeMemberPhoto(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const m = await sdb.committeeMember.findFirst({ where: { id }, select });
  if (!m?.photoUrl) return;
  await sdb.$transaction(async (tx) => {
    await tx.committeeMember.updateMany({ where: { id }, data: { photoUrl: null } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "CommitteeMember", entityId: id, before: { photoUrl: m.photoUrl }, after: { photoUrl: null } });
  });
  await getFileStore().delete(m.photoUrl).catch(() => {});
}

/** The section's heading ("ম্যানেজিং কমিটি", "গভর্নিং বডি"); empty = the default. */
export async function setCommitteeTitle(sdb: SchoolDb, schoolId: number, raw: string, actorId: number) {
  const title = raw.replace(/\s+/g, " ").trim().slice(0, 60) || null;
  const before = await sdb.schoolWebsite.findFirst({ select: { committeeTitle: true } });
  await sdb.$transaction(async (tx) => {
    if (before) await tx.schoolWebsite.updateMany({ data: { committeeTitle: title } });
    else await tx.schoolWebsite.create({ data: { schoolId, committeeTitle: title } });
    await audit(tx, { schoolId, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "SchoolWebsite", entityId: schoolId, before: { committeeTitle: before?.committeeTitle ?? null }, after: { committeeTitle: title } });
  });
}
