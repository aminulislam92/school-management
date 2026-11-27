// npm run test:db — help requests (T6.16): numbered per school and year; a school sees only its
// own; the platform answers and moves the status (logged, the school's admins told); a closed one
// takes no more replies; a school's reply opens a resolved one again. No real email is sent.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { answerAsPlatform, createHelpRequest, listAllHelp, listSchoolHelp, replyAsSchool, schoolHelp, toRecord } from "./help";
import { helpCheckCode } from "./help-proof";

const run = Date.now().toString(36);
let S: number;
let other: number;
let superId: number;
const u: Record<string, number> = {};
const told: string[] = [];
const tell = async (subject: string) => void told.push(subject);
const input = { category: "LOGIN" as const, subject: "লগইন সমস্যা", body: "শিক্ষক লগইন করতে পারছেন না।", contactPhone: "" };

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `hp-${run}`, nameBn: "সাহায্য স্কুল", nameEn: "Help School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `hp2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  superId = (await db.user.create({ data: { email: `hp-sa-${run}@x.test`, roles: { create: [{ role: "SUPER_ADMIN" }] } } })).id;
  for (const [k, schoolId] of [["admin", S], ["admin2", S], ["theirs", other]] as const) {
    u[k] = (await db.user.create({ data: { schoolId, email: `${k}-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  }
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.helpRequest.deleteMany({ where });
    await db.notification.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.user.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.userRole.deleteMany({ where: { userId: superId } });
  await db.user.delete({ where: { id: superId } });
});

describe("help requests (T6.16)", () => {
  it("numbered per school and year; the platform is told; a school sees only its own", async () => {
    const now = new Date("2026-11-27T06:00:00Z");
    const a = await createHelpRequest(forSchool(S), S, u.admin, input, { tell, now });
    const b = await createHelpRequest(forSchool(S), S, u.admin2, { ...input, subject: "দ্বিতীয়" }, { tell, now });
    const c = await createHelpRequest(forSchool(other), other, u.theirs, input, { tell, now });
    expect([a.number, b.number, c.number]).toEqual(["HR-2026-0001", "HR-2026-0002", "HR-2026-0001"]);
    expect(told).toHaveLength(3);
    expect((await listSchoolHelp(forSchool(S))).map((r) => r.number).sort()).toEqual(["HR-2026-0001", "HR-2026-0002"]);
    expect(await schoolHelp(forSchool(S), c.id)).toBeNull(); // another school's
    expect(await replyAsSchool(forSchool(S), c.id, u.admin, "x", { tell })).toEqual({ ok: false, error: "notFound" });
  });

  it("the platform answers: a reply, the status, the school's admins told, logged; the code changes with the words", async () => {
    const [r] = await listSchoolHelp(forSchool(S)).then((rows) => rows.filter((x) => x.number === "HR-2026-0001"));
    const before = helpCheckCode(toRecord((await schoolHelp(forSchool(S), r.id))!));
    expect(await answerAsPlatform(r.id, superId, { body: null, status: "OPEN" })).toEqual({ ok: false, error: "empty" });
    expect(await answerAsPlatform(r.id, superId, { body: "পাসওয়ার্ড রিসেট করে দিয়েছি।", status: "RESOLVED" })).toEqual({ ok: true });
    const full = (await schoolHelp(forSchool(S), r.id))!;
    expect([full.status, full.replies.map((x) => x.fromPlatform)]).toEqual(["RESOLVED", [true]]);
    expect(helpCheckCode(toRecord(full))).not.toBe(before);
    const bells = await db.notification.findMany({ where: { schoolId: S, kind: "help.replied" }, select: { userId: true } });
    expect(bells.map((b) => b.userId).sort()).toEqual([u.admin, u.admin2].sort());
    expect(await db.auditLog.count({ where: { schoolId: S, userId: superId, entity: "HelpRequest" } })).toBe(1);
  });

  it("a school's reply opens a resolved one again; a closed one takes no more", async () => {
    const r = (await listSchoolHelp(forSchool(S))).find((x) => x.number === "HR-2026-0001")!;
    expect(await replyAsSchool(forSchool(S), r.id, u.admin, "আবার হচ্ছে।", { tell })).toEqual({ ok: true });
    expect((await schoolHelp(forSchool(S), r.id))?.status).toBe("OPEN");
    await answerAsPlatform(r.id, superId, { body: null, status: "CLOSED" });
    expect(await replyAsSchool(forSchool(S), r.id, u.admin, "আরও", { tell })).toEqual({ ok: false, error: "closed" });
    const all = await listAllHelp("ALL", 1);
    expect(all.rows.some((x) => x.id === r.id)).toBe(true);
  });
});
