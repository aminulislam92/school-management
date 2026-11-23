// npm run test:db — SMS to a circular's applicants (T10.6): the groups by where they stand, the
// variables filled per child, credits, never twice, the history; another school finds nobody.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { changeCredits } from "@/server/sms/queue";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseApplicationForm, type RawExtras, type SeatInput } from "./admission-schema";
import { applicantGroupCounts, applicantSmsHistory, previewApplicantSms, sendApplicantSms } from "./applicant-sms";
import { parseApplicantSmsForm } from "./applicant-sms-schema";
import { APPLICATION_FILLER } from "./application-fixture";
import { submitApplication } from "./applications";
import { getCircular, saveCircular, setCircularPublished } from "./circulars";
import { acceptApplication } from "./payments";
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
  planId = (await db.plan.create({ data: { name: `AS ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `as-${run}@x.test` } })).id;
  S = await makeSchool(`as-${run}`);
  other = await makeSchool(`as2-${run}`);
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

const school = () => ({ id: S, nameBn: "বাছাই স্কুল", nameEn: "Choice School" });
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return parseApplicantSmsForm(f);
};

describe("SMS to applicants (T10.6)", () => {
  it("the groups by where they stand", async () => {
    expect(await applicantGroupCounts(sdb(), cid)).toMatchObject({ FEE_DUE: 0, ACCEPTED: 5, SELECTED: 0, ALL: 5 });
    await runSelection(sdb(), S, lotterySeat, 2, actor, AFTER);
    await publishResult(sdb(), S, lotterySeat, "", actor, AFTER);
    expect(await applicantGroupCounts(sdb(), cid)).toMatchObject({ ACCEPTED: 0, SELECTED: 2, WAITING: 2, NOT_SELECTED: 1, ALL: 5 });
    expect(await applicantGroupCounts(forSchool(other), cid)).toMatchObject({ ALL: 0 });
  });

  it("a variable the group doesn't have is refused", () => {
    expect(form({ group: "WAITING", body: "{amount}" })).toEqual({ ok: false, errors: { body: "vars:{amount}" } });
    expect(form({ group: "NOBODY", body: "x" })).toMatchObject({ ok: false, errors: { group: "group" } });
  });

  it("preview fills each child's own place; send spends credits once; the history keeps it", async () => {
    const p = form({ group: "WAITING", seatId: String(lotterySeat), body: "{app_no}: {place}" });
    if (!p.ok) throw new Error("form");
    const pv = await previewApplicantSms(sdb(), school(), cid, p.data, "TOKEN0000001");
    expect([pv.people, pv.messages]).toEqual([2, 2]);
    expect(pv.samples.map((s) => s.split(": ")[1])).toEqual(["১", "২"]);
    expect(await sendApplicantSms(sdb(), school(), cid, p.data, "TOKEN0000001", pv.credits, actor)).toMatchObject({ ok: false, error: "credits" });
    await changeCredits(sdb(), S, 50, "PURCHASE", null);
    const sent = await sendApplicantSms(sdb(), school(), cid, p.data, "TOKEN0000001", pv.credits, actor);
    expect(sent).toMatchObject({ ok: true, queued: 2 });
    const again = await previewApplicantSms(sdb(), school(), cid, p.data, "TOKEN0000001");
    expect([again.messages, again.already]).toEqual([0, 2]);
    const h = await applicantSmsHistory(sdb(), cid);
    expect(h.map((x) => [x.group, x.messages])).toEqual([["WAITING", 2]]);
    expect(await applicantSmsHistory(forSchool(other), cid)).toEqual([]);
  });
});
