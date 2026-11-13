// The small line at the bottom of every PDF the app makes ("Developed by …"), set by the super
// admin on /super/settings (PlatformSetting.pdfCredit; empty = no line). Read for each PDF, kept
// for a minute; saving it here forgets the kept one at once. A system setting: plain `db`.
import "server-only";
import { db } from "@/lib/db";

export const DEFAULT_PDF_CREDIT = "Developed by diverceit.com";
export const PDF_CREDIT_MAX = 120;

let kept: { value: string | null; until: number } | null = null;

/** The line, or null for none. Never throws: a PDF is still made when the database can't be asked. */
export async function getPdfCredit(now = Date.now()): Promise<string | null> {
  if (kept && kept.until > now) return kept.value;
  try {
    const s = await db.platformSetting.findUnique({ where: { id: 1 }, select: { pdfCredit: true } });
    const value = s ? s.pdfCredit?.trim() || null : DEFAULT_PDF_CREDIT; // no settings row yet: the default
    kept = { value, until: now + 60_000 };
    return value;
  } catch {
    return null;
  }
}

export const forgetPdfCredit = () => {
  kept = null;
};
