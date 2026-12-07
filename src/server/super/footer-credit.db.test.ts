// npm run test:db — the website's credit line: saved by the super admin, shown at once (not the
// minute-old one), switched off = no line; logged.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { footerCreditSetting, getFooterCredit, saveFooterCredit } from "./footer-credit";
import { FOOTER_CREDIT_DEFAULT } from "./footer-credit-schema";

const run = Date.now().toString(36);
let actor: number;
let kept: Awaited<ReturnType<typeof footerCreditSetting>> | null = null;

beforeAll(async () => {
  actor = (await db.user.create({ data: { email: `fc-${run}@x.test` } })).id;
  if (await db.platformSetting.findUnique({ where: { id: 1 }, select: { id: true } })) kept = await footerCreditSetting();
});
afterAll(async () => {
  if (kept) await saveFooterCredit(kept, actor);
  await db.auditLog.deleteMany({ where: { userId: actor } });
  await db.user.delete({ where: { id: actor } });
  await db.$disconnect();
});

describe("the website's credit line", () => {
  it("saved and shown at once; off = none, the words kept; logged", async () => {
    await saveFooterCredit({ ...FOOTER_CREDIT_DEFAULT, name: "Example IT", url: "https://example.com" }, actor);
    expect(await getFooterCredit()).toEqual({ on: true, text: "Designed & Developed by", name: "Example IT", url: "https://example.com" });
    await saveFooterCredit({ ...FOOTER_CREDIT_DEFAULT, on: false, name: "Example IT" }, actor);
    expect(await getFooterCredit()).toBeNull();
    expect(await footerCreditSetting()).toMatchObject({ on: false, name: "Example IT" });
    expect(await db.auditLog.count({ where: { userId: actor, entity: "PlatformSetting" } })).toBe(2);
    await saveFooterCredit(FOOTER_CREDIT_DEFAULT, actor);
    expect(await getFooterCredit()).toEqual(FOOTER_CREDIT_DEFAULT);
  });
});
