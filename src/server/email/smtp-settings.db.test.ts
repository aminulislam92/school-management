// npm run test:db — the super admin's mail server (T6.13): the password sealed in the database,
// never in the audit log, kept when the field is left empty; removed → back to .env.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { activeSmtp, clearSmtp, recentSmtpTests, recordSmtpTest, saveSmtp, smtpView } from "./smtp-settings";

const run = Date.now().toString(36);
const SECRET = `brevo-key-${run}`;
let actor: number;
const fields = { smtpHost: true, smtpPort: true, smtpSecurity: true, smtpUser: true, smtpPassEnc: true, smtpFrom: true, smtpFromName: true, smtpTestedAt: true, smtpTestOk: true } as const;
const readKept = () => db.platformSetting.findUnique({ where: { id: 1 }, select: fields });
let kept: Awaited<ReturnType<typeof readKept>> = null;

const input = { host: "smtp-relay.brevo.com", port: 587, security: "starttls" as const, user: "abc@smtp-brevo.com", password: SECRET as string | null, from: "no-reply@example.com", fromName: "Diverce IT" };

beforeAll(async () => {
  actor = (await db.user.create({ data: { email: `smtp-${run}@x.test` } })).id;
  kept = await readKept();
});
afterAll(async () => {
  if (kept) await db.platformSetting.update({ where: { id: 1 }, data: kept });
  await db.auditLog.deleteMany({ where: { userId: actor } });
  await db.user.delete({ where: { id: actor } });
  await db.$disconnect();
});

describe("the mail server setting", () => {
  it("saved with the password sealed; used at once; the audit log says only that a password was given", async () => {
    expect(await saveSmtp(input, actor)).toEqual({ ok: true });
    const row = await db.platformSetting.findUniqueOrThrow({ where: { id: 1 }, select: fields });
    expect(row.smtpPassEnc).toMatch(/^v1:/);
    expect(row.smtpPassEnc).not.toContain(SECRET);
    expect(await activeSmtp()).toEqual({ host: "smtp-relay.brevo.com", port: 587, secure: false, auth: { user: "abc@smtp-brevo.com", pass: SECRET }, from: { name: "Diverce IT", address: "no-reply@example.com" }, source: "db" });
    const view = await smtpView();
    expect(view).toMatchObject({ host: "smtp-relay.brevo.com", hasPassword: true, source: "db" });
    expect(JSON.stringify(view)).not.toContain(SECRET);
    const logs = await db.auditLog.findMany({ where: { userId: actor, entity: "PlatformSetting" } });
    expect(JSON.stringify(logs)).not.toContain(SECRET);
    // only changed fields are logged (the host may already be this one in a developer's database)
    expect(logs.at(-1)?.after).toMatchObject({ smtpPassword: "new" });
  });

  it("an empty password keeps the saved one; a new one replaces it", async () => {
    await saveSmtp({ ...input, password: null, port: 2525 }, actor);
    expect((await activeSmtp({ fresh: true }))?.auth).toEqual({ user: "abc@smtp-brevo.com", pass: SECRET });
    expect((await activeSmtp())?.port).toBe(2525);
    await saveSmtp({ ...input, password: "other-key" }, actor);
    expect((await activeSmtp())?.auth?.pass).toBe("other-key");
  });

  it("a test is remembered and counted (for the 5-in-10-minutes limit)", async () => {
    await recordSmtpTest(actor, { ok: false, reason: "auth", host: "smtp-relay.brevo.com", source: "db" });
    expect(await recentSmtpTests(actor)).toBe(1);
    expect(await smtpView()).toMatchObject({ testOk: false });
    // saving a changed server forgets the old result
    await saveSmtp({ ...input, password: null, host: "smtp.gmail.com" }, actor);
    expect((await smtpView()).testedAt).toBeNull();
  });

  it("removed: back to .env (or off); logged", async () => {
    await clearSmtp(actor);
    const row = await db.platformSetting.findUniqueOrThrow({ where: { id: 1 }, select: fields });
    expect([row.smtpHost, row.smtpPassEnc]).toEqual([null, null]);
    expect((await smtpView()).source).not.toBe("db");
    expect((await activeSmtp())?.source ?? "off").not.toBe("db");
  });
});
