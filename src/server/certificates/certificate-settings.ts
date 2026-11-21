// A school's certificate settings (T13.7): per kind the number's first part and the main
// sentence(s) in Bangla and English; once per school the letterhead's extra line and who signs.
// Saved with an audit entry (only what changed); always `sdb`. A new certificate takes the
// prefix and copies the sentences into its own `data` (writeCertificate), so reprints keep them.
import "server-only";
import type { CertificateKind, Prisma } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { CERTIFICATE_PREFIX } from "./certificate-schema";
import type { CertificateKindInput, CustomTexts, LetterheadInput } from "./certificate-text";

/** The same texts give the same string (MySQL keeps JSON keys in its own order). */
function stable(v: unknown): string {
  if (v && typeof v === "object" && !Array.isArray(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

export async function certificateSettings(sdb: SchoolDb) {
  const [rows, letterhead] = await Promise.all([
    sdb.certificateSetting.findMany({ select: { kind: true, prefix: true, texts: true } }),
    sdb.certificateLetterhead.findFirst({ select: { noteBn: true, noteEn: true, signerBn: true, signerEn: true } }),
  ]);
  const byKind = new Map(rows.map((r) => [r.kind, { prefix: r.prefix, texts: (r.texts ?? {}) as CustomTexts }]));
  return { byKind, letterhead: letterhead ?? { noteBn: null, noteEn: null, signerBn: null, signerEn: null } };
}

/** What a new certificate of this kind takes: its prefix and the school's sentences (or none). */
export async function settingFor(tx: { certificateSetting: SchoolDb["certificateSetting"] }, schoolId: number, kind: CertificateKind) {
  const s = await tx.certificateSetting.findFirst({ where: { schoolId, kind }, select: { prefix: true, texts: true } });
  const texts = (s?.texts ?? null) as CustomTexts | null;
  return { prefix: s?.prefix || CERTIFICATE_PREFIX[kind], texts: texts && Object.keys(texts).length ? texts : null };
}

export async function saveCertificateKind(sdb: SchoolDb, schoolId: number, kind: CertificateKind, input: CertificateKindInput, actorId: number) {
  await sdb.$transaction(async (tx) => {
    const old = await tx.certificateSetting.findFirst({ where: { schoolId, kind }, select: { prefix: true, texts: true } });
    const texts = input.texts as Prisma.InputJsonObject;
    await tx.certificateSetting.upsert({
      where: { schoolId_kind: { schoolId, kind } },
      create: { schoolId, kind, prefix: input.prefix, texts, updatedById: actorId },
      update: { prefix: input.prefix, texts, updatedById: actorId },
    });
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "CertificateSetting", entityId: kind,
      before: { prefix: old?.prefix ?? null, texts: stable(old?.texts ?? {}) }, after: { prefix: input.prefix, texts: stable(input.texts) },
    });
  });
}

export async function saveLetterhead(sdb: SchoolDb, schoolId: number, input: LetterheadInput, actorId: number) {
  await sdb.$transaction(async (tx) => {
    const old = await tx.certificateLetterhead.findFirst({ where: { schoolId }, select: { noteBn: true, noteEn: true, signerBn: true, signerEn: true } });
    await tx.certificateLetterhead.upsert({ where: { schoolId }, create: { schoolId, ...input, updatedById: actorId }, update: { ...input, updatedById: actorId } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "CertificateLetterhead", entityId: schoolId, before: old ?? {}, after: input });
  });
}
