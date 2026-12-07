// npm run test:db — choosing the children (T6.11): the lottery and exam runs, taking a run back,
// publishing, the parent's view before and after, the waiting list, and admitting the chosen.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { AdmissionInput } from "@/server/students/admission-schema";
import { admitStudent } from "@/server/students/admission";
import { parseApplicationForm, type RawExtras, type SeatInput } from "./admission-schema";
import { getFileStore } from "@/server/storage";
import { admissionCardsHtml } from "@/server/pdf/templates/admission-card";
import { admissionExamSms } from "@/server/sms/auto";
import { examCardData, examReady, giveExamRolls, saveExamSchedule } from "./admission-exam";
import { APPLICATION_FILLER } from "./application-fixture";
import { applicationByToken, submitApplication } from "./applications";
import { getCircular, saveCircular, setCircularPublished } from "./circulars";
import { acceptApplication } from "./payments";
import {
  admitFormValues, admitSelected, applicationForAdmit, callNextWaiting, cancelSelected, publicResult, publishResult, runSelection, saveExamMarks, selectionBoard, undoSelection,
} from "./selection";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
let lotterySeat: number;
let examSeat: number;
let cid: number;
let sectionId: number;
const sdb = () => forSchool(S);
const APPLY = new Date("2026-11-15T06:00:00Z");
const AFTER = new Date("2026-12-02T06:00:00Z"); // applications closed on 30 November

async function makeSchool(code: string) {
  const r = await createSchool(
    NewSchoolInput.parse({
      code, nameBn: "বাছাই স্কুল", nameEn: "Choice School", eiin: "", board: "", levels: ["PRIMARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@school.test`, adminPhone: "",
    }),
    actor, new Date("2026-11-01T00:00:00Z"),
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
const statusOf = async (key: string) => (await db.admissionApplication.findUniqueOrThrow({ where: { id: apps[key].id }, select: { status: true } })).status;
const statuses = async (keys: string[]) => Promise.all(keys.map(statusOf));

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SEL ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `sel-${run}@x.test` } })).id;
  S = await makeSchool(`sel-${run}`);
  other = await makeSchool(`sel2-${run}`);
  const sessionId = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S } })).id;
  const classes = (await db.schoolClass.findMany({ where: { schoolId: S, isActive: true }, orderBy: { order: "asc" }, select: { id: true } })).map((c) => c.id);
  const seat = (classId: number, seats: number, selection: "LOTTERY" | "EXAM"): SeatInput => ({ classId, seats, fee: "0.00", selection, isOpen: true, applyFrom: null, applyTo: null, minAge: null, maxAge: null });
  const r = await saveCircular(forSchool(S), S, null, { sessionId, title: "ভর্তি ২০২৭", notes: null, applyFrom: "2026-11-10", applyTo: "2026-11-30", ageOn: null, seats: [seat(classes[0], 2, "LOTTERY"), seat(classes[1], 1, "EXAM")] }, actor);
  cid = r.ok ? r.id : 0;
  await setCircularPublished(forSchool(S), S, cid, true, actor, new Date("2026-11-05"));
  [lotterySeat, examSeat] = (await getCircular(forSchool(S), cid))!.seats.map((s) => s.id);
  sectionId = (await db.section.create({ data: { schoolId: S, classId: classes[0], name: "ক", capacity: 40 } })).id;
  for (const k of ["a", "b", "c", "d"]) await apply(k, lotterySeat, `Lottery ${k.toUpperCase()}`);
  for (const k of ["x", "y", "z"]) await apply(k, examSeat, `Exam ${k.toUpperCase()}`);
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

describe("choosing by lottery", () => {
  it("not while applications are open; then 2 selected, 1 waiting, 1 not", async () => {
    expect(await runSelection(sdb(), S, lotterySeat, 1, actor, APPLY)).toEqual({ ok: false, error: "stillOpen" });
    expect(await runSelection(sdb(), S, lotterySeat, 501, actor, AFTER)).toEqual({ ok: false, error: "waitlist" });
    expect(await runSelection(sdb(), S, lotterySeat, 1, actor, AFTER)).toEqual({ ok: true, counts: { SELECTED: 2, WAITING: 1, NOT_SELECTED: 1 } });
    const seat = await db.admissionSeat.findUniqueOrThrow({ where: { id: lotterySeat } });
    expect(seat.lotterySeed).toMatch(/^[0-9a-f]{16}$/);
    // the parent still sees "accepted" until it is published
    expect((await applicationByToken(sdb(), apps.a.token))!.status).toBe("PAID");
    // the board: places 1–4
    const b = (await selectionBoard(sdb(), cid, lotterySeat))!;
    expect(b.rows.map((r) => r.meritPos)).toEqual([1, 2, 3, 4]);
  });

  it("again: a new code; taken back: everyone accepted again", async () => {
    const first = (await db.admissionSeat.findUniqueOrThrow({ where: { id: lotterySeat } })).lotterySeed;
    expect((await runSelection(sdb(), S, lotterySeat, 1, actor, AFTER)).ok).toBe(true);
    expect((await db.admissionSeat.findUniqueOrThrow({ where: { id: lotterySeat } })).lotterySeed).not.toBe(first);
    expect(await undoSelection(sdb(), S, lotterySeat, actor)).toEqual({ ok: true });
    expect(await statuses(["a", "b", "c", "d"])).toEqual(["PAID", "PAID", "PAID", "PAID"]);
    expect(await undoSelection(sdb(), S, lotterySeat, actor)).toEqual({ ok: false, error: "notRun" });
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "AdmissionSeat", action: { in: ["SELECT", "RESELECT", "UNSELECT"] } } })).toBe(3);
  });

  it("published: the parent sees it, the lists are fixed, the website shows them", async () => {
    expect(await publishResult(sdb(), S, lotterySeat, "", actor, AFTER)).toEqual({ ok: false, error: "notRun" });
    await runSelection(sdb(), S, lotterySeat, 1, actor, AFTER);
    const p = await publishResult(sdb(), S, lotterySeat, "১৫ ডিসেম্বরের মধ্যে ভর্তি হতে হবে।", actor, AFTER);
    expect(p.ok && p.notices!.map((x) => x.result)).toEqual(["SELECTED", "SELECTED", "WAITING", "NOT_SELECTED"]);
    expect(p.ok && p.notices![2].place).toBe(1);
    expect(await publishResult(sdb(), S, lotterySeat, "", actor, AFTER)).toEqual({ ok: false, error: "published" });
    expect(await runSelection(sdb(), S, lotterySeat, 1, actor, AFTER)).toEqual({ ok: false, error: "published" });

    const order = await db.admissionApplication.findMany({ where: { seatId: lotterySeat }, orderBy: { meritPos: "asc" }, select: { token: true, status: true } });
    const waiting = await applicationByToken(sdb(), order[2].token);
    expect([waiting!.status, waiting!.waitingPlace]).toEqual(["WAITING", 1]);
    const chosen = await applicationByToken(sdb(), order[0].token);
    expect([chosen!.status, chosen!.seat.resultNote]).toEqual(["SELECTED", "১৫ ডিসেম্বরের মধ্যে ভর্তি হতে হবে।"]);

    const pub = await publicResult(sdb(), cid, lotterySeat);
    expect([pub!.chosen.length, pub!.waiting.length]).toEqual([2, 1]);
    expect(await publicResult(forSchool(other), cid, lotterySeat)).toBeNull();
    expect(await publicResult(sdb(), cid, examSeat)).toBeNull(); // not published

    // the seats and the way of choosing stay as they were chosen with
    const c = (await getCircular(sdb(), cid))!;
    const seats = c.seats.map((s): SeatInput => ({ classId: s.classId, seats: s.id === lotterySeat ? 3 : s.seats, fee: "0.00", selection: s.selection, isOpen: s.isOpen, applyFrom: null, applyTo: null, minAge: null, maxAge: null }));
    const saved = await saveCircular(sdb(), S, cid, { sessionId: c.sessionId, title: c.title, notes: null, applyFrom: "2026-11-10", applyTo: "2026-11-30", ageOn: null, seats }, actor);
    expect(saved.ok ? null : saved.errors).toEqual({ [`seats_${c.seats[0].classId}`]: "chosenLocked" });
  });

  it("a chosen child who doesn't come: off the list; the next one waiting is called", async () => {
    const order = await db.admissionApplication.findMany({ where: { seatId: lotterySeat }, orderBy: { meritPos: "asc" }, select: { id: true, token: true } });
    expect(await cancelSelected(sdb(), S, order[0].id, "", actor)).toEqual({ ok: false, error: "reason" });
    expect(await cancelSelected(sdb(), S, order[0].id, "সময়মতো আসেনি", actor)).toEqual({ ok: true });
    const copy = await applicationByToken(sdb(), order[0].token);
    expect([copy!.status, copy!.decisionNote]).toEqual(["NOT_SELECTED", "সময়মতো আসেনি"]);
    const called = await callNextWaiting(sdb(), S, lotterySeat, actor);
    expect(called.ok && called.called!.applicationId).toBe(order[2].id);
    expect(await callNextWaiting(sdb(), S, lotterySeat, actor)).toEqual({ ok: false, error: "nobodyWaiting" });
    expect(await callNextWaiting(sdb(), S, examSeat, actor)).toEqual({ ok: false, error: "notPublished" });
  });
});

describe("the admission test: date, rolls, admit cards, SMS", () => {
  const when = { examAt: new Date("2026-12-05T04:00:00Z"), examPlace: "মূল ভবন, নিচতলা", examNote: "কলম আনতে হবে" };
  it("only an EXAM class has a test; the rolls go by application number and never change", async () => {
    expect(await saveExamSchedule(sdb(), S, lotterySeat, when, actor)).toEqual({ ok: false, error: "notExam" });
    expect(await saveExamSchedule(forSchool(other), other, examSeat, when, actor)).toEqual({ ok: false, error: "notFound" });
    expect(await saveExamSchedule(sdb(), S, examSeat, when, actor)).toEqual({ ok: true });
    expect(await giveExamRolls(sdb(), S, examSeat, actor)).toEqual({ ok: true, given: 3, from: 1, to: 3 });
    expect(await giveExamRolls(sdb(), S, examSeat, actor)).toEqual({ ok: false, error: "noneToRoll" });
    const rolls = await db.admissionApplication.findMany({ where: { seatId: examSeat }, orderBy: { appNo: "asc" }, select: { id: true, examRoll: true } });
    expect(rolls.map((r) => r.examRoll)).toEqual([1, 2, 3]);
    expect(rolls[0].id).toBe(apps.x.id);
  });
  it("the admit cards: the whole class by roll, or the parent's one child", async () => {
    const all = await examCardData(sdb(), examSeat);
    expect(all?.cards.map((c) => [c.roll, c.appNo])).toEqual([[1, apps.x.appNo], [2, apps.y.appNo], [3, apps.z.appNo]]);
    expect(all?.cards[0].photo).toMatch(/^data:image\/webp;base64,/); // T18.0: WebP
    expect(all?.exam).toEqual({ at: when.examAt, place: "মূল ভবন, নিচতলা", rules: ["কলম আনতে হবে"] });
    expect((await examCardData(sdb(), examSeat, apps.y.id))?.cards.map((c) => c.roll)).toEqual([2]);
    expect(await examCardData(sdb(), lotterySeat)).toBeNull();
    expect(await examCardData(forSchool(other), examSeat)).toBeNull();
    const html = admissionCardsHtml({ data: all!, bn: true, fontCss: "", number: String, when: "৫ ডিসেম্বর", labels: { title: "প্রবেশপত্র", test: "ভর্তি পরীক্ষা", session: "শিক্ষাবর্ষ", roll: "রোল", name: "নাম", father: "পিতা", mother: "মাতা", class: "শ্রেণি", appNo: "আবেদন", when: "সময়", where: "কেন্দ্র", room: "কক্ষ", seat: "আসন", photo: "ছবি", rulesTitle: "নির্দেশনা", rules: ["প্রবেশপত্র আনুন"], headTeacher: "প্রধান শিক্ষক", eiin: "EIIN" } });
    expect(html.match(/class="card"/g)).toHaveLength(3);
    expect(html.match(/class="sheet"/g)).toHaveLength(2); // two to a page
    expect(html).toContain("<li>কলম আনতে হবে</li><li>প্রবেশপত্র আনুন</li>");
  });
  it("one SMS each; a new date goes out again, the same one doesn't", async () => {
    await db.schoolSetting.update({ where: { schoolId: S }, data: { smsCreditBalance: 100 } });
    const school = { id: S, nameBn: "স্কুল", nameEn: "School", phone: null };
    const items = [apps.x, apps.y, apps.z].map((a, i) => ({ to: `0171${String(i + 1).padStart(7, "0")}`, applicationId: a.id, roll: i + 1 }));
    const cls = { nameBn: "দ্বিতীয় শ্রেণি", nameEn: "Class Two" };
    expect(await admissionExamSms(sdb(), school, cls, { at: when.examAt, place: when.examPlace }, items)).toMatchObject({ status: "queued", queued: 3 });
    expect(await admissionExamSms(sdb(), school, cls, { at: when.examAt, place: when.examPlace }, items)).toEqual({ status: "nothing" });
    const later = new Date("2026-12-06T04:30:00Z");
    expect(await admissionExamSms(sdb(), school, cls, { at: later, place: when.examPlace }, items.slice(0, 1))).toMatchObject({ status: "queued", queued: 1 });
    const sent = await db.smsMessage.findMany({ where: { schoolId: S, refKey: { startsWith: `adm-exam-${apps.x.id}:` } }, orderBy: { id: "asc" }, select: { body: true } });
    expect(sent.map((m) => m.body)).toEqual([
      "স্কুল: দ্বিতীয় শ্রেণি ভর্তি পরীক্ষা ৫ ডিসেম্বর, সকাল ১০:০০, মূল ভবন, নিচতলা। রোল ১। প্রবেশপত্র আবেদনের কপিতে।",
      "স্কুল: দ্বিতীয় শ্রেণি ভর্তি পরীক্ষা ৬ ডিসেম্বর, সকাল ১০:৩০, মূল ভবন, নিচতলা। রোল ১। প্রবেশপত্র আবেদনের কপিতে।",
    ]);
    expect(examReady({ selection: "EXAM", examAt: when.examAt }, { status: "PAID", examRoll: 1 })).toBe(true);
    expect(examReady({ selection: "EXAM", examAt: when.examAt }, { status: "REJECTED", examRoll: 1 })).toBe(false);
    expect(examReady({ selection: "EXAM", examAt: null }, { status: "PAID", examRoll: 1 })).toBe(false);
  });
});

describe("choosing by exam marks", () => {
  it("marks first; absent are not ranked; a changed mark takes the run back", async () => {
    expect(await runSelection(sdb(), S, examSeat, 1, actor, AFTER)).toEqual({ ok: false, error: "marksMissing:3" });
    const bad = await saveExamMarks(sdb(), S, examSeat, [{ id: apps.x.id, marks: "abc", absent: false }], actor);
    expect(bad).toEqual({ ok: false, error: "marks", errors: { [apps.x.id]: "marks" } });
    expect(await saveExamMarks(sdb(), S, examSeat, [{ id: apps.x.id, marks: "72.5", absent: false }, { id: apps.y.id, marks: "88", absent: false }, { id: apps.z.id, marks: "", absent: true }], actor)).toEqual({ ok: true });
    expect(await runSelection(sdb(), S, examSeat, 5, actor, AFTER)).toEqual({ ok: true, counts: { SELECTED: 1, WAITING: 1, NOT_SELECTED: 1 } });
    expect(await statuses(["x", "y", "z"])).toEqual(["WAITING", "SELECTED", "NOT_SELECTED"]);
    expect((await db.admissionApplication.findUniqueOrThrow({ where: { id: apps.z.id } })).meritPos).toBeNull();
    // a mark changes → the run is gone (run again)
    await saveExamMarks(sdb(), S, examSeat, [{ id: apps.x.id, marks: "90", absent: false }], actor);
    expect(await statuses(["x", "y", "z"])).toEqual(["PAID", "PAID", "PAID"]);
    expect(await saveExamMarks(sdb(), S, lotterySeat, [], actor)).toEqual({ ok: false, error: "notExam" });
  });
});

describe("admitting the chosen", () => {
  it("all at once into a section, in merit order; once only", async () => {
    const before = await db.admissionApplication.findMany({ where: { seatId: lotterySeat, status: "SELECTED" }, orderBy: { meritPos: "asc" }, select: { id: true } });
    expect(await admitSelected(sdb(), S, examSeat, sectionId, actor, AFTER)).toEqual({ ok: false, error: "notPublished" });
    expect(await admitSelected(sdb(), S, lotterySeat, 999999, actor, AFTER)).toEqual({ ok: false, error: "section" });
    // the form way, for the first one
    const form = (await applicationForAdmit(sdb(), before[0].id))!;
    const v = admitFormValues(form, sectionId, "2026-12-02");
    expect([v["student.birthRegNo"], v["student.fatherName"], v.guardianWho, v["enrollment.sectionId"]]).toEqual([form.birthRegNo, "করিম উদ্দিন", "FATHER", String(sectionId)]);
    const r = await admitSelected(sdb(), S, lotterySeat, sectionId, actor, AFTER);
    expect(r.ok && r.outcomes!.map((o) => o.ok)).toEqual([true, true]);
    const rows = await db.admissionApplication.findMany({ where: { id: { in: before.map((b) => b.id) } }, select: { status: true, studentId: true } });
    expect(rows.every((x) => x.status === "ADMITTED" && x.studentId)).toBe(true);
    const rolls = await db.enrollment.findMany({ where: { sectionId }, orderBy: { roll: "asc" }, select: { roll: true, student: { select: { id: true } } } });
    expect(rolls.map((e) => e.roll)).toEqual([1, 2]);
    expect(await admitSelected(sdb(), S, lotterySeat, sectionId, actor, AFTER)).toEqual({ ok: false, error: "nobodyToAdmit" });
    expect(await applicationForAdmit(sdb(), before[0].id)).toBeNull(); // admitted: not again
    // the website still lists the admitted among the chosen
    expect((await publicResult(sdb(), cid, lotterySeat))!.chosen.length).toBe(2);
  });

  it("the parents in full: an uncle as guardian, the father's own mobile, the photo copied", async () => {
    const waiting = await db.admissionApplication.findFirstOrThrow({ where: { seatId: lotterySeat, status: { in: ["WAITING", "NOT_SELECTED"] } }, select: { id: true, photoKey: true } });
    await db.admissionApplication.update({
      where: { id: waiting.id },
      data: {
        status: "SELECTED", guardianRelation: "OTHER", guardianName: "রফিক উদ্দিন", guardianLabel: "চাচা", guardianNid: "5555555555", guardianOccupation: "প্রবাসী", phone: "01722000001",
        fatherNameEn: "MD. KARIM UDDIN", fatherPhone: "01822000001", fatherNid: "1234567890", fatherOccupation: "প্রবাসী", motherDead: true,
      },
    });
    // T10.11: the subjects chosen on the application come ticked on the admission form
    const v11 = admitFormValues({ ...(await applicationForAdmit(sdb(), waiting.id))!, electiveSubjectIds: [12, 15], optionalSubjectId: 15 }, sectionId, "2026-12-02");
    expect([v11["enrollment.electiveSubjectIds"], v11["enrollment.optionalSubjectId"]]).toEqual([["12", "15"], "15"]);
    const form = (await applicationForAdmit(sdb(), waiting.id))!;
    const v = admitFormValues(form, sectionId, "2026-12-02");
    expect([v["enrollment.electiveSubjectIds"], v["enrollment.optionalSubjectId"]]).toEqual([[], ""]); // none asked (class One)
    expect([v.guardianWho, v["other.relationLabel"], v["other.name"], v["other.phone"], v["other.nid"], v["other.occupation"], v["student.fatherPhone"], v["student.motherDead"]]).toEqual(["OTHER", "চাচা", "রফিক উদ্দিন", "01722000001", "5555555555", "প্রবাসী", "01822000001", "on"]);
    const r = await admitSelected(sdb(), S, lotterySeat, sectionId, actor, AFTER);
    expect(r.ok && r.outcomes!.map((o) => o.ok)).toEqual([true]);
    const s = await db.student.findFirstOrThrow({
      where: { application: { id: waiting.id } },
      select: { photoUrl: true, fatherName: true, fatherNameEn: true, fatherNid: true, fatherOccupation: true, motherDead: true, guardians: { orderBy: { isPrimary: "desc" }, select: { relation: true, relationLabel: true, isPrimary: true, guardian: { select: { name: true, phone: true, nid: true } } } } },
    });
    expect(s).toMatchObject({ fatherName: "করিম উদ্দিন", fatherNameEn: "MD. KARIM UDDIN", fatherNid: "1234567890", fatherOccupation: "প্রবাসী", motherDead: true });
    expect(s.guardians.map((g) => [g.relation, g.relationLabel, g.isPrimary, g.guardian.name, g.guardian.phone, g.guardian.nid])).toEqual([
      ["OTHER", "চাচা", true, "রফিক উদ্দিন", "01722000001", "5555555555"],
      ["FATHER", null, false, "করিম উদ্দিন", "01822000001", "1234567890"],
    ]);
    // the student's own copy of the photo (the application keeps its file)
    expect(s.photoUrl).toMatch(new RegExp(`^schools/${S}/students/\\d+-[0-9a-f]{12}\\.webp$`));
    expect(await getFileStore().get(s.photoUrl!)).toEqual(await getFileStore().get(waiting.photoKey!));
  });

  it("the same application can't make a second student", async () => {
    const admitted = await db.admissionApplication.findFirstOrThrow({ where: { seatId: lotterySeat, status: "ADMITTED" }, select: { id: true } });
    const session = await db.academicSession.findFirstOrThrow({ where: { schoolId: S } });
    const input = AdmissionInput.parse({
      student: { nameBn: "আরেক শিশু", nameEn: "Another Child", dateOfBirth: "2020-01-01", gender: "MALE", religion: "ISLAM", bloodGroup: "", birthRegNo: "20209999999999999", presentAddress: "", permanentAddress: "", sameAddress: false, previousSchool: "", admissionDate: "2026-12-02" },
      guardians: [{ relation: "FATHER", name: "করিম", phone: "01999999999", nid: "", occupation: "", isPrimary: true }],
      enrollment: { sessionId: session.id, sectionId, roll: 9, groupId: "", electiveSubjectIds: [], optionalSubjectId: "" },
    });
    expect(await admitStudent(sdb(), S, input, actor, { acceptWarnings: true, applicationId: admitted.id })).toEqual({ ok: false, errors: { form: "applicationTaken" } });
    expect(await db.student.count({ where: { schoolId: S, birthRegNo: "20209999999999999" } })).toBe(0); // nothing saved
  });
});
