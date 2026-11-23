// npm run test:db — the chosen's last day to get admitted (T10.2): set on publishing, moved for
// the class, past it taken off with the next ones called in one click, the parent's copy, and the
// daily reminder.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseApplicationForm, type RawExtras, type SeatInput } from "./admission-schema";
import { APPLICATION_FILLER } from "./application-fixture";
import { applicationByToken, submitApplication } from "./applications";
import { getCircular, saveCircular, setCircularPublished } from "./circulars";
import { runAdmissionReminders } from "./deadline-job";
import { acceptApplication } from "./payments";
import { lapseAndCall, publishResult, runSelection, selectionBoard, setSeatAdmitBy } from "./selection";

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
  planId = (await db.plan.create({ data: { name: `DL ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `dl-${run}@x.test` } })).id;
  S = await makeSchool(`dl-${run}`);
  other = await makeSchool(`dl2-${run}`);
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

const by = async () => Object.fromEntries((await db.admissionApplication.findMany({ where: { seatId: lotterySeat }, select: { id: true, status: true, admitBy: true } })).map((a) => [a.id, [a.status, a.admitBy?.toISOString().slice(0, 10) ?? null]]));

describe("the last day to get admitted (T10.2)", () => {
  it("publishing with a last day gives it to the chosen", async () => {
    await runSelection(sdb(), S, lotterySeat, 2, actor, AFTER);
    const p = await publishResult(sdb(), S, lotterySeat, "", actor, AFTER, "2026-12-10");
    expect(p.ok && p.notices!.filter((x) => x.result === "SELECTED").map((x) => x.admitBy)).toEqual(["2026-12-10", "2026-12-10"]);
    const rows = Object.values(await by());
    expect(rows.filter(([s]) => s === "SELECTED").map(([, d]) => d)).toEqual(["2026-12-10", "2026-12-10"]);
    expect(rows.filter(([s]) => s === "WAITING").map(([, d]) => d)).toEqual([null, null]);
  });

  it("the class's day moves the chosen on it", async () => {
    expect(await setSeatAdmitBy(sdb(), S, lotterySeat, "2026-12-12", actor)).toEqual({ ok: true, moved: 2 });
    expect(await setSeatAdmitBy(sdb(), S, lotterySeat, "2026-12-12", actor)).toEqual({ ok: true, moved: 0 });
    expect(await setSeatAdmitBy(forSchool(other), other, lotterySeat, "2026-12-12", actor)).toEqual({ ok: false, error: "notFound" });
  });

  it("past it: taken off, the next ones called with their own day, the parent sees both", async () => {
    expect(await lapseAndCall(sdb(), S, lotterySeat, "সময়মতো ভর্তি হয়নি", "2026-12-16", actor, "2026-12-12")).toEqual({ ok: false, error: "noneLapsed" });
    const board = (await selectionBoard(sdb(), cid, lotterySeat))!;
    const chosen = board.rows.filter((r) => r.status === "SELECTED").map((r) => r.id);
    const waiting = board.rows.filter((r) => r.status === "WAITING").map((r) => r.id);
    const r = await lapseAndCall(sdb(), S, lotterySeat, "সময়মতো ভর্তি হয়নি", "2026-12-16", actor, "2026-12-13");
    expect(r.ok && [r.lapsed, r.called!.map((c) => c.applicationId)]).toEqual([2, waiting]);
    const now = await by();
    for (const id of chosen) expect(now[id]).toEqual(["NOT_SELECTED", "2026-12-12"]);
    for (const id of waiting) expect(now[id]).toEqual(["SELECTED", "2026-12-16"]);
    const lapsedRow = await db.admissionApplication.findUniqueOrThrow({ where: { id: chosen[0] }, select: { token: true, lapsedAt: true } });
    expect(lapsedRow.lapsedAt).not.toBeNull();
    const off = await applicationByToken(sdb(), lapsedRow.token);
    expect([off!.status, off!.decisionNote, off!.admitBy]).toEqual(["NOT_SELECTED", "সময়মতো ভর্তি হয়নি", null]);
    const calledToken = (await db.admissionApplication.findUniqueOrThrow({ where: { id: waiting[0] }, select: { token: true } })).token;
    expect((await applicationByToken(sdb(), calledToken))!.admitBy).toBe("2026-12-16");
  });

  it("the daily reminder: two days before, for the chosen not yet admitted", async () => {
    const report = await runAdmissionReminders("2026-12-14");
    const mine = report.find((x) => x.school === `dl-${run}`);
    expect(mine).toBeDefined();
    expect(await runAdmissionReminders("2026-12-15").then((x) => x.find((y) => y.school === `dl-${run}`))).toBeUndefined();
  });
});
