// npm run test:db — a school's own domain (T6.5).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { setCustomDomain } from "./custom-domain";
import { NewSchoolInput } from "./school-schema";
import { createSchool } from "./schools";

const run = Date.now().toString(36);
let actor: number;
let planId: number;
const S: number[] = [];
const dom = (x: string) => `${x}-${run}.edu.bd`;

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `CD ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `cd-${run}@x.test` } })).id;
  for (const k of ["a", "b"]) {
    const r = await createSchool(
      NewSchoolInput.parse({
        code: `cd${k}-${run}`, nameBn: "ডোমেইন", nameEn: "Domain", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `cd${k}-${run}@school.test`, adminPhone: "",
      }),
      actor, new Date(),
    );
    if (!r.ok) throw new Error("setup");
    S.push(r.schoolId);
  }
}, 60_000);

afterAll(async () => {
  const where = { schoolId: { in: S } };
  await db.auditLog.deleteMany({ where });
  await db.subscription.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
  await db.gradeScale.deleteMany({ where });
  await db.smsTemplate.deleteMany({ where });
  await db.leaveType.deleteMany({ where });
  await db.feeType.deleteMany({ where });
  await db.group.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.deleteMany({ where: { id: { in: S } } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("own domain", () => {
  it("saves it cleaned up, audited; the same again changes nothing", async () => {
    expect(await setCustomDomain(S[0], `https://www.${dom("abc").toUpperCase()}/login`, actor)).toEqual({ ok: true, changed: true, domain: dom("abc") });
    expect((await db.school.findUniqueOrThrow({ where: { id: S[0] } })).customDomain).toBe(dom("abc"));
    expect(await db.auditLog.findFirst({ where: { schoolId: S[0], action: "DOMAIN" } })).toMatchObject({ before: { customDomain: null }, after: { customDomain: dom("abc") } });
    expect(await setCustomDomain(S[0], dom("abc"), actor)).toEqual({ ok: true, changed: false, domain: dom("abc") });
  });

  it("another school's domain, a bad one or ours is refused", async () => {
    expect(await setCustomDomain(S[1], `www.${dom("abc")}`, actor)).toEqual({ ok: false, error: "taken" });
    expect(await setCustomDomain(S[1], "not a domain", actor)).toEqual({ ok: false, error: "format" });
    expect(await setCustomDomain(S[1], `x.${process.env.ROOT_DOMAIN ?? "localhost"}`, actor)).toMatchObject({ ok: false });
    expect(await setCustomDomain(999_999_999, dom("zzz"), actor)).toEqual({ ok: false, error: "notFound" });
    expect((await db.school.findUniqueOrThrow({ where: { id: S[1] } })).customDomain).toBeNull();
  });

  it("removed with an empty value; then another school may take it", async () => {
    expect(await setCustomDomain(S[0], "  ", actor)).toEqual({ ok: true, changed: true, domain: null });
    expect(await db.auditLog.count({ where: { schoolId: S[0], action: "DOMAIN_REMOVE" } })).toBe(1);
    expect(await setCustomDomain(S[1], dom("abc"), actor)).toMatchObject({ ok: true, changed: true });
  });
});
