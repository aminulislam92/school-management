// The credit line at the bottom of every school's website ("Designed & Developed by Diverce IT",
// the name a link to https://diverceit.com), set by the super admin on /super/settings
// (PlatformSetting.footerCredit*). Read for each page, kept for a minute; saving here forgets the
// kept one at once. A system setting: plain `db`. Logged.
import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { FOOTER_CREDIT_DEFAULT, type FooterCredit } from "./footer-credit-schema";

const select = { footerCreditOn: true, footerCreditText: true, footerCreditName: true, footerCreditUrl: true } as const;
const fromRow = (s: { footerCreditOn: boolean; footerCreditText: string; footerCreditName: string; footerCreditUrl: string | null } | null): FooterCredit =>
  s ? { on: s.footerCreditOn, text: s.footerCreditText, name: s.footerCreditName, url: s.footerCreditUrl } : FOOTER_CREDIT_DEFAULT; // no settings row yet: the default

/** The setting as saved (the form). */
export async function footerCreditSetting(): Promise<FooterCredit> {
  return fromRow(await db.platformSetting.findUnique({ where: { id: 1 }, select }));
}

let kept: { value: FooterCredit | null; until: number } | null = null;

/** What the website shows, or null when switched off. Never throws: the page still shows without it. */
export async function getFooterCredit(now = Date.now()): Promise<{ text: string; name: string; url: string | null } | null> {
  if (kept && kept.until > now) return kept.value;
  try {
    const s = await footerCreditSetting();
    const value = s.on && s.name ? s : null;
    kept = { value, until: now + 60_000 };
    return value;
  } catch {
    return null;
  }
}

export async function saveFooterCredit(value: FooterCredit, actorId: number) {
  const before = await footerCreditSetting();
  const data = { footerCreditOn: value.on, footerCreditText: value.text, footerCreditName: value.name, footerCreditUrl: value.url };
  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
    await audit(tx, { schoolId: null, userId: actorId, action: "UPDATE", entity: "PlatformSetting", entityId: 1, before: { footerCredit: before.on, footerCreditText: before.text, footerCreditName: before.name, footerCreditUrl: before.url }, after: { footerCredit: value.on, footerCreditText: value.text, footerCreditName: value.name, footerCreditUrl: value.url } });
  });
  kept = null;
}
