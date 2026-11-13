// npm run test:db — the line at the bottom of every PDF: saved by the super admin, read for each PDF.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { DEFAULT_PDF_CREDIT, getPdfCredit } from "@/server/pdf/credit";
import { platformSettings, savePdfCredit } from "./platform-settings";

const run = Date.now().toString(36);
let actor: number;
let kept: { pdfCredit: string | null } | null = null;

beforeAll(async () => {
  actor = (await db.user.create({ data: { email: `ps-${run}@x.test` } })).id;
  kept = await db.platformSetting.findUnique({ where: { id: 1 }, select: { pdfCredit: true } });
});
afterAll(async () => {
  if (kept) await db.platformSetting.update({ where: { id: 1 }, data: { pdfCredit: kept.pdfCredit } });
  await db.auditLog.deleteMany({ where: { userId: actor } });
  await db.user.delete({ where: { id: actor } });
  await db.$disconnect();
});

describe("PDF credit line", () => {
  it("saved, read back at once, empty = none; logged", async () => {
    expect(await savePdfCredit("  Developed by   Example IT  ", actor)).toEqual({ ok: true });
    expect(await platformSettings()).toEqual({ pdfCredit: "Developed by Example IT" });
    expect(await getPdfCredit()).toBe("Developed by Example IT"); // not the minute-old one
    expect(await savePdfCredit("", actor)).toEqual({ ok: true });
    expect(await getPdfCredit()).toBeNull();
    const log = await db.auditLog.findFirstOrThrow({ where: { userId: actor, entity: "PlatformSetting" }, orderBy: { id: "asc" } });
    expect(log.after).toEqual({ pdfCredit: "Developed by Example IT" });
  });

  it("refuses too long text and tags", async () => {
    expect(await savePdfCredit("x".repeat(121), actor)).toEqual({ ok: false, error: "long" });
    expect(await savePdfCredit("<b>Me</b>", actor)).toEqual({ ok: false, error: "html" });
    expect(DEFAULT_PDF_CREDIT).toBe("Developed by diverceit.com");
  });
});
