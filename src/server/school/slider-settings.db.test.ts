// npm run test:db — the slider's animation (website settings): saved and audited; the same again
// changes nothing; a school without a website row gets one; the home page reads it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { getWebsite, saveSliderSettings } from "./website";

const run = Date.now().toString(36);
let S: number;
let admin: number;
const sdb = () => forSchool(S);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `sl-${run}`, nameBn: "স্লাইডার", nameEn: "Slider", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `sl-${run}@x.test` } })).id;
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.auditLog.deleteMany({ where });
  await db.schoolWebsite.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("slider animation settings", () => {
  it("saved (a website row made when there is none), audited; the same again changes nothing", async () => {
    expect(await getWebsite(sdb())).toBeNull();
    expect(await saveSliderSettings(sdb(), S, { effect: "ZOOM_SLIDE", seconds: 7 }, admin)).toEqual({ changed: true });
    expect(await getWebsite(sdb())).toMatchObject({ sliderEffect: "ZOOM_SLIDE", sliderSeconds: 7, theme: "green" });
    expect(await saveSliderSettings(sdb(), S, { effect: "ZOOM_SLIDE", seconds: 7 }, admin)).toEqual({ changed: false });
    await saveSliderSettings(sdb(), S, { effect: "SLIDE", seconds: 7 }, admin);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "SchoolWebsite" }, orderBy: { id: "desc" } });
    expect([log.before, log.after]).toEqual([{ sliderEffect: "ZOOM_SLIDE" }, { sliderEffect: "SLIDE" }]);
  });
});
