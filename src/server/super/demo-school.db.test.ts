// npm run test:db — demo schools (T22.1): the code typed again; a paying customer's school (money
// for SMS credits or the subscription) or one with its own domain can't become one; back to normal
// always; both ways in the school's audit log; another school untouched.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { demoBlockers, setSchoolDemo } from "./demo-school";

const run = Date.now().toString(36);
let A: number;
let B: number;
let actor: number;

beforeAll(async () => {
  A = (await db.school.create({ data: { code: `dma-${run}`, nameBn: "ডেমো", nameEn: "Demo", levels: [] } })).id;
  B = (await db.school.create({ data: { code: `dmb-${run}`, nameBn: "আসল", nameEn: "Real", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: null, email: `dm-${run}@x.test` } })).id;
});

afterAll(async () => {
  const where = { schoolId: { in: [A, B] } };
  await db.auditLog.deleteMany({ where });
  await db.smsCreditTransaction.deleteMany({ where });
  await db.user.deleteMany({ where: { id: actor } });
  await db.school.deleteMany({ where: { id: { in: [A, B] } } });
});

describe("demo schools (T22.1)", () => {
  it("on with the code typed again; off always; both in the audit log; the other school untouched", async () => {
    expect(await setSchoolDemo(A, true, "wrong", actor)).toEqual({ ok: false, error: "confirm" });
    expect(await setSchoolDemo(A, true, ` DMA-${run} `, actor)).toEqual({ ok: true, changed: true });
    expect(await setSchoolDemo(A, true, "", actor)).toEqual({ ok: true, changed: false });
    expect((await db.school.findUniqueOrThrow({ where: { id: B } })).isDemo).toBe(false);
    expect(await setSchoolDemo(A, false, "", actor)).toEqual({ ok: true, changed: true });
    const log = await db.auditLog.findMany({ where: { schoolId: A, action: "DEMO" }, orderBy: { id: "asc" } });
    expect(log.map((l) => l.after)).toEqual([{ isDemo: true }, { isDemo: false }]);
    expect(await setSchoolDemo(999_999_999, true, "x", actor)).toEqual({ ok: false, error: "notFound" });
  });

  it("a paying customer's school or one with its own domain: refused", async () => {
    await db.smsCreditTransaction.create({ data: { schoolId: B, type: "PURCHASE", credits: 1000, amount: "500.00" } });
    await db.school.update({ where: { id: B }, data: { customDomain: `dm-${run}.edu.bd` } });
    expect(await demoBlockers(B)).toEqual(["credits", "domain"]);
    expect(await setSchoolDemo(B, true, `dmb-${run}`, actor)).toEqual({ ok: false, error: "credits" });
    expect((await db.school.findUniqueOrThrow({ where: { id: B } })).isDemo).toBe(false);
    // free credits given by the super admin don't count
    expect(await demoBlockers(A)).toEqual([]);
  });
});
