// npm run test:db — the school's public home page (T6.8).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { getFileStore } from "@/server/storage";
import { getWebsite, isPublicNoticeFile, publicHome, publicNoticeById, removeWebsiteImage, saveWebsite, setWebsiteImage } from "./website";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let admin: number;
let planId: number;
const sdb = () => forSchool(S);
const NOW = new Date();
const keys: string[] = [];

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `WS ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `ws-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `ws-${run}`, nameBn: "ওয়েব স্কুল", nameEn: "Web School", eiin: "123456", board: "", levels: ["PRIMARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `ws-${run}@school.test`, adminPhone: "",
    }),
    actor, NOW,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  admin = (await db.user.findFirstOrThrow({ where: { schoolId: S } })).id;
  const n = (title: string, o: object) => db.notice.create({ data: { schoolId: S, title, body: "x", createdById: admin, ...o } });
  await n("public", { audience: "ALL", onWebsite: true, publishedAt: new Date(NOW.getTime() - 60_000), attachmentUrl: `schools/${S}/notices/1-aa.pdf` });
  await n("draft", { audience: "ALL", onWebsite: true, publishedAt: null });
  await n("not on site", { audience: "ALL", onWebsite: false, publishedAt: NOW });
  await n("later", { audience: "ALL", onWebsite: true, publishedAt: new Date(NOW.getTime() + 3_600_000) });
}, 60_000);

afterAll(async () => {
  for (const k of keys) await getFileStore().delete(k).catch(() => {});
  const where = { schoolId: S };
  await db.notice.deleteMany({ where });
  await db.schoolWebsite.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.subscription.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
  await db.gradeScale.deleteMany({ where });
  await db.smsTemplate.deleteMany({ where });
  await db.feeType.deleteMany({ where });
  await db.group.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("public home page", () => {
  it("without settings: the school profile, public notices only, counts, staff names", async () => {
    const h = await publicHome(sdb(), S, NOW);
    expect(h.site).toBeNull();
    expect(h.school).toMatchObject({ nameBn: "ওয়েব স্কুল", eiin: "123456" });
    expect(h.notices.map((x) => x.title)).toEqual(["public"]);
    expect(h.stats.classes).toBe(5);
    expect(h.staff[0]).toEqual({ id: expect.any(Number), nameBn: null, nameEn: "Admin", designation: expect.any(String) });
    expect(Object.keys(h.staff[0])).not.toContain("phone");
  });

  it("saves the words and colour (created once, then changed), audited", async () => {
    const input = { theme: "navy", tagline: "আলো", about: "পরিচিতি", foundedYear: 1990, headName: "রহিম", headTitle: null, headMessage: "বাণী", showTeachers: false, showStats: true };
    await saveWebsite(sdb(), S, input, admin);
    await saveWebsite(sdb(), S, { ...input, theme: "teal" }, admin);
    expect(await db.schoolWebsite.count({ where: { schoolId: S } })).toBe(1);
    expect(await getWebsite(sdb())).toMatchObject({ theme: "teal", foundedYear: 1990, showTeachers: false });
    expect(await db.auditLog.findFirst({ where: { schoolId: S, entity: "SchoolWebsite", action: "UPDATE" }, orderBy: { id: "desc" } })).toMatchObject({ before: { theme: "navy" }, after: { theme: "teal" } });
  });

  it("the banner: 16:9 JPEG with a public name, replaced and removed", async () => {
    const png = await sharp({ create: { width: 2000, height: 800, channels: 3, background: "#0a7" } }).png().toBuffer();
    const r = await setWebsiteImage(sdb(), S, "banner", png, admin);
    if (!r.ok) throw new Error("upload");
    keys.push(r.key);
    expect(r.key).toMatch(new RegExp(`^schools/${S}/site-banner-[a-f0-9]+\\.jpg$`));
    expect(await sharp((await getFileStore().get(r.key))!).metadata()).toMatchObject({ width: 1600, height: 900, format: "jpeg" });
    expect((await getWebsite(sdb()))?.bannerUrl).toBe(r.key);
    await removeWebsiteImage(sdb(), S, "banner", admin);
    expect((await getWebsite(sdb()))?.bannerUrl).toBeNull();
    expect(await getFileStore().get(r.key)).toBeNull();
  });

  it("a notice page and its PDF are public only while it is on the website and out", async () => {
    const [pub, draft, off] = await Promise.all(["public", "draft", "not on site"].map((t) => db.notice.findFirstOrThrow({ where: { schoolId: S, title: t } })));
    expect(await publicNoticeById(sdb(), pub.id, NOW)).toMatchObject({ title: "public" });
    expect(await publicNoticeById(sdb(), draft.id, NOW)).toBeNull();
    expect(await publicNoticeById(sdb(), off.id, NOW)).toBeNull();
    expect(await isPublicNoticeFile(S, `schools/${S}/notices/1-aa.pdf`, NOW)).toBe(true);
    expect(await isPublicNoticeFile(S + 1, `schools/${S}/notices/1-aa.pdf`, NOW)).toBe(false);
    await db.notice.update({ where: { id: pub.id }, data: { onWebsite: false } });
    expect(await isPublicNoticeFile(S, `schools/${S}/notices/1-aa.pdf`, NOW)).toBe(false);
  });
});
