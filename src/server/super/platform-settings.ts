// Platform settings the super admin keeps on /super/settings (not SMS ones: those are on /super/sms).
// Plain `db`: the one PlatformSetting row belongs to no school.
import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { DEFAULT_PDF_CREDIT, forgetPdfCredit, PDF_CREDIT_MAX } from "@/server/pdf/credit";

export async function platformSettings() {
  const s = await db.platformSetting.findUnique({ where: { id: 1 }, select: { pdfCredit: true } });
  return { pdfCredit: s ? (s.pdfCredit ?? "") : DEFAULT_PDF_CREDIT };
}

/** The line at the bottom of every PDF; empty = none. */
export async function savePdfCredit(raw: string, actorId: number): Promise<{ ok: true } | { ok: false; error: "long" | "html" }> {
  const value = raw.replace(/\s+/g, " ").trim();
  if (value.length > PDF_CREDIT_MAX) return { ok: false, error: "long" };
  if (/[<>]/.test(value)) return { ok: false, error: "html" };
  const before = await platformSettings();
  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({ where: { id: 1 }, update: { pdfCredit: value }, create: { id: 1, pdfCredit: value } });
    await audit(tx, { schoolId: null, userId: actorId, action: "UPDATE", entity: "PlatformSetting", entityId: 1, before: { pdfCredit: before.pdfCredit }, after: { pdfCredit: value } });
  });
  forgetPdfCredit();
  return { ok: true };
}
