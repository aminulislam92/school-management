// npm run test:db — the admission test's rooms, seat plan, attendance sheet and subject marks (T10.7).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseApplicationForm, type RawExtras, type SeatInput } from "./admission-schema";
import { APPLICATION_FILLER } from "./application-fixture";
import { submitApplication } from "./applications";
import { getCircular, saveCircular, setCircularPublished } from "./circulars";
import { admissionSeatPlanHtml, type AdmissionSeatPlanLabels } from "@/server/pdf/templates/admission-seat-plan";
import { examCardData, examSeatPlanData, giveExamRolls, saveExamRooms, saveExamSchedule, saveExamSubjects } from "./admission-exam";
import { acceptApplication } from "./payments";
import { saveExamMarks } from "./selection";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
let lotterySeat: number;
let examSeat: number;
let cid: number;
const sdb = () => forSchool(S);
const APPLY = new Date("2026-11-15T06:00:00Z");

async function makeSchool(code: string) {
  const r = await createSchool(
    NewSchoolInput.parse({
      code, nameBn: "বাছাই স্কুল", nameEn: "Choice School", eiin: "", board: "", levels: ["PRIMARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@school.test`, adminPhone: "",
    }),
    actor, new Date(),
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
  planId = (await db.plan.create({ data: { name: `EP ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `ep-${run}@x.test` } })).id;
  S = await makeSchool(`ep-${run}`);
  other = await makeSchool(`ep2-${run}`);
  const sessionId = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S } })).id;
  const classes = (await db.schoolClass.findMany({ where: { schoolId: S, isActive: true }, orderBy: { order: "asc" }, select: { id: true } })).map((c) => c.id);
  const seat = (classId: number, seats: number, selection: "LOTTERY" | "EXAM"): SeatInput => ({ classId, seats, fee: "0.00", selection, isOpen: true, applyFrom: null, applyTo: null, minAge: null, maxAge: null });
  const r = await saveCircular(forSchool(S), S, null, { sessionId, title: "ভর্তি ২০২৭", notes: null, applyFrom: "2026-11-10", applyTo: "2026-11-30", ageOn: null, seats: [seat(classes[0], 2, "LOTTERY"), seat(classes[1], 2, "EXAM")] }, actor);
  cid = r.ok ? r.id : 0;
  await setCircularPublished(forSchool(S), S, cid, true, actor, new Date("2026-11-05"));
  [lotterySeat, examSeat] = (await getCircular(forSchool(S), cid))!.seats.map((s) => s.id);
  for (const k of ["a", "b", "c", "d"]) await apply(k, examSeat, `Exam ${k.toUpperCase()}`);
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

const L: AdmissionSeatPlanLabels = {
  plan: "সিট প্ল্যান", attendance: "হাজিরা শিট", summary: "সব কক্ষ", room: "কক্ষ", seats: "আসন", rolls: "রোল", seat: "আসন", roll: "রোল", name: "নাম", appNo: "আবেদন",
  signature: "স্বাক্ষর", present: "উপস্থিত", absent: "অনুপস্থিত", invigilator: "পরিদর্শক", when: "সময়", where: "কেন্দ্র", class: "শ্রেণি", printed: "প্রিন্ট", noSeat: "আসন নেই",
  short: "আসন কম", count: (n) => `${n} জন`,
};
const html = (kind: "plan" | "attendance", data: NonNullable<Awaited<ReturnType<typeof examSeatPlanData>>>) =>
  admissionSeatPlanHtml({ data, kind, labels: L, bn: true, fontCss: "", number: String, when: "৫ ডিসেম্বর", printed: "আজ" });
const marksOf = async (key: string) => {
  const a = await db.admissionApplication.findUniqueOrThrow({ where: { id: apps[key].id }, select: { examMarks: true, examAbsent: true, examSubjectMarks: true } });
  return [a.examMarks === null ? null : Number(a.examMarks), a.examAbsent, a.examSubjectMarks];
};

describe("the admission test's rooms and seat plan (T10.7)", () => {
  it("rooms: only an EXAM class of this school; the rolls given must fit", async () => {
    expect(await saveExamSchedule(sdb(), S, examSeat, { examAt: new Date("2026-12-05T04:00:00Z"), examPlace: "মূল ভবন", examNote: "" }, actor)).toEqual({ ok: true });
    expect(await giveExamRolls(sdb(), S, examSeat, actor)).toMatchObject({ ok: true, given: 4, from: 1, to: 4 });
    expect(await saveExamRooms(sdb(), S, lotterySeat, "১০১, ২", actor)).toEqual({ ok: false, error: "notExam" });
    expect(await saveExamRooms(forSchool(other), other, examSeat, "১০১, ২", actor)).toEqual({ ok: false, error: "notFound" });
    expect(await saveExamRooms(sdb(), S, examSeat, "১০১", actor)).toEqual({ ok: false, error: "rooms.line", line: 1 });
    expect(await saveExamRooms(sdb(), S, examSeat, "১০১, ৩", actor)).toEqual({ ok: false, error: "roomsShort:1" });
    expect(await examSeatPlanData(sdb(), examSeat)).toBeNull(); // no rooms yet
    expect(await saveExamRooms(sdb(), S, examSeat, "১০১, ২\n১০২, ৩", actor)).toEqual({ ok: true });
    const seat = await db.admissionSeat.findUniqueOrThrow({ where: { id: examSeat }, select: { examRooms: true } });
    expect(seat.examRooms).toEqual([{ name: "১০১", seats: 2 }, { name: "১০২", seats: 3 }]);
  });
  it("the admit cards and the seat plan put each roll in its room and seat", async () => {
    const cards = await examCardData(sdb(), examSeat);
    expect(cards?.cards.map((c) => [c.roll, c.place])).toEqual([
      [1, { room: "১০১", seat: 1 }], [2, { room: "১০১", seat: 2 }], [3, { room: "১০২", seat: 1 }], [4, { room: "১০২", seat: 2 }],
    ]);
    const plan = await examSeatPlanData(sdb(), examSeat);
    expect(plan?.rows.map((r) => r.appNo)).toEqual(["a", "b", "c", "d"].map((k) => apps[k].appNo));
    expect(plan?.short).toBe(0);
    expect(await examSeatPlanData(forSchool(other), examSeat)).toBeNull();
    const doors = html("plan", plan!);
    expect(doors.match(/class="page"/g)).toHaveLength(3); // the summary and two rooms
    expect(doors).toContain("কক্ষ: ১০২");
    const sheet = html("attendance", plan!);
    expect(sheet.match(/class="page"/g)).toHaveLength(2);
    expect(sheet.match(/class="sign"/g)).toHaveLength(4); // one box each (no subjects)
  });
  it("a child who stops sitting leaves an empty seat: nobody else moves", async () => {
    await db.admissionApplication.update({ where: { id: apps.b.id }, data: { status: "REJECTED" } });
    const plan = await examSeatPlanData(sdb(), examSeat);
    expect(plan?.rows.map((r) => [r.roll, r.place?.room, r.place?.seat])).toEqual([[1, "১০১", 1], [3, "১০২", 1], [4, "১০২", 2]]);
    await db.admissionApplication.update({ where: { id: apps.b.id }, data: { status: "PAID" } });
  });
});

describe("the admission test's subjects and marks (T10.7)", () => {
  it("subject-wise marks make the total; wrong ones are refused by the box", async () => {
    expect(await saveExamSubjects(sdb(), S, examSeat, "বাংলা, ৩০\nবাংলা, ২০", actor)).toEqual({ ok: false, error: "subjects.duplicate", line: 2 });
    expect(await saveExamSubjects(sdb(), S, examSeat, "বাংলা, ৩০\nগণিত, ৪০", actor)).toEqual({ ok: true });
    const plan = await examSeatPlanData(sdb(), examSeat);
    expect(html("attendance", plan!).match(/class="sign"/g)).toHaveLength(8); // a box per subject
    const e = (k: string, subjects: string[], absent = false) => ({ id: apps[k].id, marks: "", absent, subjects });
    expect(await saveExamMarks(sdb(), S, examSeat, [e("a", ["২৫.৫", "40"]), e("c", ["31", "1"]), e("d", ["20", ""])], actor)).toEqual({
      ok: false, error: "subjectMarks", errors: { [`${apps.c.id}_0`]: "over", [`${apps.d.id}_1`]: "incomplete" },
    });
    expect(await marksOf("a")).toEqual([null, false, null]); // nothing saved
    expect(await saveExamMarks(sdb(), S, examSeat, [e("a", ["২৫.৫", "40"]), e("b", ["", ""], true), e("c", ["30", "0.1"])], actor)).toEqual({ ok: true });
    expect(await marksOf("a")).toEqual([65.5, false, { "বাংলা": "25.50", "গণিত": "40.00" }]);
    expect(await marksOf("b")).toEqual([null, true, null]);
    expect(await marksOf("c")).toEqual([30.1, false, { "বাংলা": "30.00", "গণিত": "0.10" }]);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "MARKS" }, orderBy: { id: "desc" } });
    expect((log.after as Record<string, string>)[apps.a.appNo]).toBe("65.50 (বাংলা 25.50, গণিত 40.00)");
  });
  it("subjects can't change once marks are in; cleared, the class goes back to a total", async () => {
    expect(await saveExamSubjects(sdb(), S, examSeat, "বাংলা, ৩০\nগণিত, ৪০", actor)).toEqual({ ok: true }); // the same: nothing to do
    expect(await saveExamSubjects(sdb(), S, examSeat, "", actor)).toEqual({ ok: false, error: "marksGiven:2" });
    const clear = (k: string) => ({ id: apps[k].id, marks: "", absent: false, subjects: ["", ""] });
    expect(await saveExamMarks(sdb(), S, examSeat, [clear("a"), clear("b"), clear("c")], actor)).toEqual({ ok: true });
    expect(await saveExamSubjects(sdb(), S, examSeat, "", actor)).toEqual({ ok: true });
    expect((await db.admissionSeat.findUniqueOrThrow({ where: { id: examSeat }, select: { examSubjects: true } })).examSubjects).toBeNull();
    expect(await saveExamMarks(sdb(), S, examSeat, [{ id: apps.a.id, marks: "৭০.৫", absent: false }, { id: apps.c.id, marks: "1000", absent: false }], actor)).toEqual({
      ok: false, error: "marks", errors: { [apps.c.id]: "marks" },
    });
    expect(await saveExamMarks(sdb(), S, examSeat, [{ id: apps.a.id, marks: "৭০.৫", absent: false }], actor)).toEqual({ ok: true });
    expect(await marksOf("a")).toEqual([70.5, false, null]);
  });
});
