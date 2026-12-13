// npm run test:db — the facilities row moving by itself: on until the school switches it off (a
// website row made if there is none), audited, the same again changes nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { facilitiesAuto, setFacilitiesAuto } from "./facilities";

const run = Date.now().toString(36);
let S: number;
let admin: number;
const sdb = () => forSchool(S);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `fa-${run}`, nameBn: "সুবিধা", nameEn: "Facilities", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `fa-${run}@x.test` } })).id;
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.auditLog.deleteMany({ where });
  await db.schoolWebsite.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("facilities moving by themselves", () => {
  it("on by default; switched off and on, audited; the same again changes nothing", async () => {
    expect(await facilitiesAuto(sdb())).toBe(true);
    expect(await setFacilitiesAuto(sdb(), S, true, admin)).toEqual({ changed: false });
    expect(await setFacilitiesAuto(sdb(), S, false, admin)).toEqual({ changed: true });
    expect(await facilitiesAuto(sdb())).toBe(false);
    expect(await setFacilitiesAuto(sdb(), S, true, admin)).toEqual({ changed: true });
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: "SchoolWebsite" }, orderBy: { id: "asc" }, select: { after: true } });
    expect(logs.map((l) => l.after)).toEqual([{ facilitiesAuto: false }, { facilitiesAuto: true }]);
  });
});
