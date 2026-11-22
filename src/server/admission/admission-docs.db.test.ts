// npm run test:db — the papers of an application (T10.4): what a class asks for, the parent's
// upload (checked by its content), the office's ticks, and no admission until the required
// originals are seen; another school finds nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseApplicationForm, type RawExtras, type SeatInput } from "./admission-schema";
import { applicationDocs, saveDocChecks, saveSeatDocs, uploadDoc } from "./admission-docs";
import { APPLICATION_FILLER, TEST_PHOTO } from "./application-fixture";
import { submitApplication } from "./applications";
import { getCircular, saveCircular, setCircularPublished } from "./circulars";
import { acceptApplication } from "./payments";
import { admitSelected, publishResult, runSelection } from "./selection";

const JPEG = Buffer.from(TEST_PHOTO.split(",")[1], "base64");

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
let lotterySeat: number;
let sectionId: number;
let cid: number;
const sdb = () => forSchool(S);
const APPLY = new Date("2026-11-15T06:00:00Z");
const AFTER = new Date("2026-12-02T06:00:00Z"); // applications closed on 30 November

async function makeSchool(code: string) {
  const r = await createSchool(
    NewSchoolInput.parse({
      code, nameBn: "বাছাই স্কুল", nameEn: "Choice School", eiin: "", board: "", levels: ["PRIMARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@school.test`, adminPhone: "",
    }),
    actor, new Date(), // today: the daily reminder looks at the plan as it is now
  );
  if (!r.ok) throw new Error("setup");
  return r.schoolId;
}

const NO: RawExtras = { groupId: "", sscRoll: "", sscRegNo: "", sscBoard: "", sscYear: "", sscGpa: "", electiveSubjectIds: "", optionalSubjectId: "" };
let n = 0;
const apps: Record<string, { id: number; token: string; appNo: string }> = {};
async function apply(key: string, seatId: number, nameEn: string) {
  n++;
  const f = new FormData();
  const v = {
    seatId: String(seatId), nameBn: "শিশু", nameEn, dateOfBirth: "2020-03-01", gender: "MALE", religion: "ISLAM", birthRegNo: `2020${String(n).padStart(13, "0")}`,
    prevSchool: "আলো স্কুল", prevClass: "প্রথম", fatherName: "করিম উদ্দিন", motherName: "সালমা", guardianRelation: "FATHER", phone: `0171${String(n).padStart(7, "0")}`, ...APPLICATION_FILLER,
  };
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  const p = parseApplicationForm(f, APPLY);
  if (!p.ok) throw new Error(JSON.stringify(p.errors));
  const r = await submitApplication(sdb(), S, cid, p.data, NO, null, APPLY);
  if (!r.ok) throw new Error(r.error);
  const a = await db.admissionApplication.findUniqueOrThrow({ where: { token: r.token }, select: { id: true } });
  expect((await acceptApplication(sdb(), S, a.id, actor, APPLY)).ok).toBe(true); // a free seat: accepted by the office
  apps[key] = { id: a.id, token: r.token, appNo: r.appNo };
}

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `DC ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `dc-${run}@x.test` } })).id;
  S = await makeSchool(`dc-${run}`);
  other = await makeSchool(`dc2-${run}`);
  const sessionId = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S } })).id;
  const classes = (await db.schoolClass.findMany({ where: { schoolId: S, isActive: true }, orderBy: { order: "asc" }, select: { id: true } })).map((c) => c.id);
  const seat = (classId: number, seats: number, selection: "LOTTERY" | "EXAM"): SeatInput => ({ classId, seats, fee: "0.00", selection, isOpen: true, applyFrom: null, applyTo: null, minAge: null, maxAge: null });
  const r = await saveCircular(forSchool(S), S, null, { sessionId, title: "ভর্তি ২০২৭", notes: null, applyFrom: "2026-11-10", applyTo: "2026-11-30", ageOn: null, seats: [seat(classes[0], 2, "LOTTERY"), seat(classes[1], 1, "EXAM")] }, actor);
  cid = r.ok ? r.id : 0;
  await setCircularPublished(forSchool(S), S, cid, true, actor, new Date("2026-11-05"));
  [lotterySeat] = (await getCircular(forSchool(S), cid))!.seats.map((s) => s.id);
  sectionId = (await db.section.create({ data: { schoolId: S, classId: classes[0], name: "ক", capacity: 40 } })).id;
  for (const k of ["a", "b", "c", "d", "e"]) await apply(k, lotterySeat, `Lottery ${k.toUpperCase()}`);
}, 90_000);

afterAll(async () => {
  for (const id of [S, other]) {
    const where = { schoolId: id };
    await db.admissionDocument.deleteMany({ where });
    await db.admissionPayment.deleteMany({ where });
    await db.admissionApplication.deleteMany({ where });
    await db.admissionSeat.deleteMany({ where });
    await db.admissionCircular.deleteMany({ where });
    await db.enrollmentSubject.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.guardian.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.section.deleteMany({ where });
    await db.smsMessage.deleteMany({ where });
    await db.smsCreditTransaction.deleteMany({ where });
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
    await db.school.delete({ where: { id } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("the papers of an application (T10.4)", () => {
  it("a class asks; the parent uploads a picture; a wrong file or a paper not asked is refused", async () => {
    expect(await saveSeatDocs(sdb(), S, cid, new Map([[lotterySeat, { BIRTH_REG: "REQUIRED", TC: "OPTIONAL" }]]), actor)).toEqual({ ok: true, changed: 1 });
    const a = apps.a;
    expect(await uploadDoc(sdb(), S, a.token, "BIRTH_REG", JPEG)).toEqual({ ok: true });
    expect(await uploadDoc(sdb(), S, a.token, "TC", Buffer.from("<html><script>alert(1)</script></html>"))).toEqual({ ok: false, error: "type" });
    expect(await uploadDoc(sdb(), S, a.token, "PREV_RESULT", JPEG)).toEqual({ ok: false, error: "kind" });
    expect(await uploadDoc(forSchool(other), other, a.token, "BIRTH_REG", JPEG)).toEqual({ ok: false, error: "notFound" });
    const d = (await applicationDocs(sdb(), a.id))!;
    expect(d.rows.map((r) => [r.kind, r.need, !!r.fileKey, !!r.seenAt])).toEqual([["BIRTH_REG", "REQUIRED", true, false], ["TC", "OPTIONAL", false, false]]);
    expect(d.notSeen).toEqual(["BIRTH_REG"]);
    // a new upload replaces the old file
    const before = d.rows[0].fileKey;
    await uploadDoc(sdb(), S, a.token, "BIRTH_REG", JPEG);
    expect((await applicationDocs(sdb(), a.id))!.rows[0].fileKey).not.toBe(before);
  });

  it("no admission until the required originals are seen", async () => {
    await runSelection(sdb(), S, lotterySeat, 2, actor, AFTER);
    await publishResult(sdb(), S, lotterySeat, "", actor, AFTER);
    const first = await admitSelected(sdb(), S, lotterySeat, sectionId, actor);
    expect(first.ok && first.outcomes!.map((o) => (o.ok ? "ok" : o.error))).toEqual(["docsNotSeen:1", "docsNotSeen:1"]);
    const chosen = await db.admissionApplication.findMany({ where: { seatId: lotterySeat, status: "SELECTED" }, select: { id: true } });
    for (const c of chosen) expect(await saveDocChecks(sdb(), S, c.id, ["BIRTH_REG"], actor)).toEqual({ ok: true, changed: 1 });
    expect(await saveDocChecks(sdb(), S, chosen[0].id, ["BIRTH_REG"], actor)).toEqual({ ok: true, changed: 0 });
    const second = await admitSelected(sdb(), S, lotterySeat, sectionId, actor);
    expect(second.ok && second.outcomes!.every((o) => o.ok)).toBe(true);
    expect(await saveDocChecks(forSchool(other), other, chosen[0].id, [], actor)).toEqual({ ok: false, error: "notFound" });
  });
});
