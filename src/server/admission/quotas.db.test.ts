// npm run test:db — quotas and twins (T10.5): the circular's rules, the parent's claim, the
// quota's proof required, the run giving quota seats first and twins together, a refused claim
// counting as none, locked after publishing; another school finds nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseApplicationForm, type RawExtras, type SeatInput } from "./admission-schema";
import { applicationDocs } from "./admission-docs";
import { APPLICATION_FILLER } from "./application-fixture";
import { submitApplication } from "./applications";
import { getCircular, saveCircular, setCircularPublished } from "./circulars";
import { acceptApplication } from "./payments";
import { claimQuota, saveQuotas, setQuota } from "./quotas";
import { publishResult, runSelection } from "./selection";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
let lotterySeat: number;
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
  planId = (await db.plan.create({ data: { name: `QT ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `qt-${run}@x.test` } })).id;
  S = await makeSchool(`qt-${run}`);
  other = await makeSchool(`qt2-${run}`);
  const sessionId = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S } })).id;
  const classes = (await db.schoolClass.findMany({ where: { schoolId: S, isActive: true }, orderBy: { order: "asc" }, select: { id: true } })).map((c) => c.id);
  const seat = (classId: number, seats: number, selection: "LOTTERY" | "EXAM"): SeatInput => ({ classId, seats, fee: "0.00", selection, isOpen: true, applyFrom: null, applyTo: null, minAge: null, maxAge: null });
  const r = await saveCircular(forSchool(S), S, null, { sessionId, title: "ভর্তি ২০২৭", notes: null, applyFrom: "2026-11-10", applyTo: "2026-11-30", ageOn: null, seats: [seat(classes[0], 2, "LOTTERY"), seat(classes[1], 1, "EXAM")] }, actor);
  cid = r.ok ? r.id : 0;
  await setCircularPublished(forSchool(S), S, cid, true, actor, new Date("2026-11-05"));
  [lotterySeat] = (await getCircular(forSchool(S), cid))!.seats.map((s) => s.id);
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

const row = (key: string) => db.admissionApplication.findUniqueOrThrow({ where: { id: apps[key].id }, select: { status: true, selectedVia: true } });

describe("quotas and twins (T10.5)", () => {
  it("the parent claims a quota and names a twin; wrong ones are refused; the proof becomes required", async () => {
    expect(await claimQuota(sdb(), S, apps.e.token, { quota: "DISABLED", twin: "" })).toEqual({ ok: false, error: "off" });
    expect(await saveQuotas(sdb(), S, cid, { list: [{ kind: "DISABLED", mode: "SEATS", value: 1 }], twins: true }, actor)).toEqual({ ok: true });
    expect(await claimQuota(sdb(), S, apps.e.token, { quota: "DISABLED", twin: "" })).toEqual({ ok: true });
    expect(await claimQuota(sdb(), S, apps.d.token, { quota: "SIBLING", twin: "" })).toEqual({ ok: false, error: "quota" });
    expect(await claimQuota(sdb(), S, apps.a.token, { quota: "", twin: "1999-0001" })).toEqual({ ok: false, error: "twin" });
    expect(await claimQuota(sdb(), S, apps.a.token, { quota: "", twin: apps.b.appNo })).toEqual({ ok: true });
    expect(await claimQuota(forSchool(other), other, apps.a.token, { quota: "", twin: "" })).toEqual({ ok: false, error: "notFound" });
    const docs = (await applicationDocs(sdb(), apps.e.id))!;
    expect(docs.rows.map((r) => [r.kind, r.need])).toEqual([["QUOTA_PROOF", "REQUIRED"]]);
  });

  it("the run: the quota seat first, twins together", async () => {
    expect((await runSelection(sdb(), S, lotterySeat, 1, actor, AFTER)).ok).toBe(true);
    expect(await row("e")).toEqual({ status: "SELECTED", selectedVia: "DISABLED" });
    const [a, b] = [await row("a"), await row("b")];
    expect(a.status === "SELECTED").toBe(b.status === "SELECTED"); // one chosen → both
    const chosen = await db.admissionApplication.count({ where: { seatId: lotterySeat, status: "SELECTED" } });
    expect(chosen).toBe(a.status === "SELECTED" ? 3 : 2); // two seats, and a seat more for a twin
  });

  it("a refused claim counts as none; locked once published", async () => {
    expect(await setQuota(sdb(), S, apps.e.id, { quota: "DISABLED", twin: "", refused: true }, actor)).toEqual({ ok: true });
    expect(await claimQuota(sdb(), S, apps.e.token, { quota: "", twin: "" })).toEqual({ ok: false, error: "closed" }); // chosen already
    await runSelection(sdb(), S, lotterySeat, 1, actor, AFTER);
    expect((await row("e")).selectedVia).not.toBe("DISABLED");
    await publishResult(sdb(), S, lotterySeat, "", actor, AFTER);
    expect(await saveQuotas(sdb(), S, cid, { list: [], twins: false }, actor)).toEqual({ ok: false, error: "published" });
    expect(await setQuota(sdb(), S, apps.e.id, { quota: "", twin: "", refused: false }, actor)).toEqual({ ok: false, error: "published" });
    expect(await setQuota(forSchool(other), other, apps.e.id, { quota: "", twin: "", refused: false }, actor)).toEqual({ ok: false, error: "notFound" });
  });
});
