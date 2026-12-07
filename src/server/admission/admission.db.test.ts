// npm run test:db — online admission (T6.9): circulars with seats, publishing, and parents'
// applications (numbers, one child once, limits, the school's switches).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { addClassSubject, ClassSubjectInput, saveElectiveRule } from "@/server/academic/class-subjects";
import { createSubject, NewSubjectInput } from "@/server/academic/subjects";
import { APPLY_PER_PHONE, parseApplicationForm, type ApplicationInput, type CircularInput, type RawExtras, type SeatInput } from "./admission-schema";
import { getFileStore } from "@/server/storage";
import { APPLICATION_FILLER } from "./application-fixture";
import { changeApplicationSubjects, subjectCounts } from "./application-subjects";
import { admissionOnline, applicationByToken, findApplication, listApplications, parseApplicationParams, submitApplication } from "./applications";
import { deleteCircular, getCircular, listCirculars, publicCircular, publicCirculars, saveCircular, setCircularPublished, setSeatOpen } from "./circulars";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
let sessionId: number;
let classes: number[];
const sdb = () => forSchool(S);
const NOW = new Date("2026-11-15T06:00:00Z");

async function makeSchool(code: string) {
  const r = await createSchool(
    NewSchoolInput.parse({
      code, nameBn: "ভর্তি স্কুল", nameEn: "Admission School", eiin: "", board: "", levels: ["PRIMARY", "SECONDARY", "HIGHER_SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@school.test`, adminPhone: "",
    }),
    actor, new Date("2026-11-01T00:00:00Z"),
  );
  if (!r.ok) throw new Error("setup");
  return r.schoolId;
}

const seat = (classId: number, seats: number, fee: string, selection: SeatInput["selection"], o: Partial<SeatInput> = {}): SeatInput => ({ classId, seats, fee, selection, isOpen: true, applyFrom: null, applyTo: null, minAge: null, maxAge: null, ...o });
const circular = (o: Partial<CircularInput> = {}): CircularInput => ({
  sessionId, title: "২০২৭ ভর্তি", notes: "বয়স ৫+", applyFrom: "2026-11-10", applyTo: "2026-11-30", ageOn: null,
  seats: [seat(classes[0], 40, "300.00", "LOTTERY"), seat(classes[1], 30, "0.00", "EXAM")], ...o,
});

const NO_EXTRAS: RawExtras = { groupId: "", sscRoll: "", sscRegNo: "", sscBoard: "", sscYear: "", sscGpa: "", electiveSubjectIds: "", optionalSubjectId: "" };
const submit = (circularId: number, input: ApplicationInput, ip: string | null, now: Date, extras: Partial<RawExtras> = {}) =>
  submitApplication(sdb(), S, circularId, input, { ...NO_EXTRAS, ...extras }, ip, now);

let n = 0;
function child(seatId: number, o: Record<string, string> = {}): ApplicationInput {
  n++;
  const f = new FormData();
  const v = {
    seatId: String(seatId), nameBn: "রাহিম", nameEn: "Rahim", dateOfBirth: "2020-03-01", gender: "MALE", religion: "ISLAM", birthRegNo: `2020${String(n).padStart(13, "0")}`,
    prevSchool: "আলো স্কুল", prevClass: "প্রথম", fatherName: "করিম", motherName: "সালমা", guardianRelation: "FATHER", phone: `0171${String(n).padStart(7, "0")}`, ...APPLICATION_FILLER, ...o,
  };
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  const r = parseApplicationForm(f, NOW);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.data;
}

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `AD ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `ad-${run}@x.test` } })).id;
  S = await makeSchool(`ad-${run}`);
  other = await makeSchool(`ad2-${run}`);
  sessionId = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S } })).id;
  classes = (await db.schoolClass.findMany({ where: { schoolId: S, isActive: true }, orderBy: { order: "asc" }, select: { id: true } })).map((c) => c.id);
}, 60_000);

afterAll(async () => {
  for (const id of [S, other]) {
    const where = { schoolId: id };
    await db.admissionApplication.deleteMany({ where });
    await db.admissionSeat.deleteMany({ where });
    await db.admissionCircular.deleteMany({ where });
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
    await db.electiveRule.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.subject.deleteMany({ where });
    await db.group.deleteMany({ where });
    await db.schoolClass.deleteMany({ where });
    await db.schoolSetting.deleteMany({ where });
    await db.school.delete({ where: { id } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("circulars", () => {
  let id: number;

  it("a draft with seats per class; not on the website yet", async () => {
    const r = await saveCircular(sdb(), S, null, circular(), actor);
    expect(r.ok).toBe(true);
    id = r.ok ? r.id : 0;
    const c = await getCircular(sdb(), id);
    expect(c?.seats.map((s) => [s.classId, s.seats, s.fee, s.selection])).toEqual([[classes[0], 40, "300", "LOTTERY"], [classes[1], 30, "0", "EXAM"]]);
    expect(c?.applyFrom.toISOString()).toBe("2026-11-09T18:00:00.000Z");
    expect(await publicCircular(sdb(), id, NOW)).toBeNull();
    expect((await listCirculars(sdb()))[0]).toMatchObject({ id, seats: 70, applications: 0 });
  });

  it("another school's class or session is refused", async () => {
    const theirs = await db.schoolClass.findFirstOrThrow({ where: { schoolId: other }, select: { id: true } });
    expect(await saveCircular(sdb(), S, null, circular({ seats: [seat(theirs.id, 5, "0.00", "LOTTERY")] }), actor)).toEqual({ ok: false, errors: { seats: "noSeats" } });
    const theirSession = await db.academicSession.findFirstOrThrow({ where: { schoolId: other }, select: { id: true } });
    expect(await saveCircular(sdb(), S, null, circular({ sessionId: theirSession.id }), actor)).toEqual({ ok: false, errors: { sessionId: "required" } });
  });

  it("publishing: not after the last day; then it shows", async () => {
    expect(await setCircularPublished(sdb(), S, id, true, actor, new Date("2026-12-05"))).toEqual({ ok: false, error: "ended" });
    expect(await setCircularPublished(sdb(), S, id, true, actor, new Date("2026-11-05"))).toEqual({ ok: true });
    expect((await publicCircular(sdb(), id, NOW))?.seats.map((s) => s.fee)).toEqual(["300", "0"]);
    expect((await publicCirculars(sdb(), NOW)).map((c) => c.id)).toEqual([id]);
    expect(await publicCircular(forSchool(other), id, NOW)).toBeNull();
    expect((await db.auditLog.findFirst({ where: { schoolId: S, entity: "AdmissionCircular", action: "PUBLISH" } }))?.entityId).toBe(String(id));
  });

  it("a published one can't be deleted", async () => {
    expect(await deleteCircular(sdb(), S, id, actor)).toEqual({ ok: false, error: "inUse" });
  });

  describe("applications", () => {
    let seatA: number;
    let seatB: number;
    let token: string;

    beforeAll(async () => {
      const c = await getCircular(sdb(), id);
      [seatA, seatB] = c!.seats.map((s) => s.id);
    });

    it("gets a number and a secret link; the copy and the lookup find it", async () => {
      const r = await submit(id, child(seatA, { phone: "01811000001", birthRegNo: "20201111111111111" }), "10.0.0.1", NOW);
      expect(r).toMatchObject({ ok: true, appNo: "2027-0001".replace("2027", (await db.academicSession.findUniqueOrThrow({ where: { id: sessionId } })).name.slice(0, 4)) });
      token = r.ok ? r.token : "";
      const copy = await applicationByToken(sdb(), token);
      expect(copy).toMatchObject({ status: "SUBMITTED", phone: "01811000001", seat: { fee: "300" } });
      expect(await applicationByToken(forSchool(other), token)).toBeNull();
      expect(await findApplication(sdb(), copy!.appNo.replace(/-0+/, "-"), "01811000001")).toBe(token);
      expect(await findApplication(sdb(), copy!.appNo, "01811000002")).toBeNull();
      // the number lost: the child's birth registration number (Bangla digits, spaces) and the same mobile
      expect(await findApplication(sdb(), "২০২০ ১১১১ ১১১১ ১১১১ ১", "01811000001")).toBe(token);
      expect(await findApplication(sdb(), "20201111111111111", "01811000002")).toBeNull();
      expect(await findApplication(forSchool(other), "20201111111111111", "01811000001")).toBeNull();
      const second = await submit(id, child(seatB), "10.0.0.1", NOW);
      expect(second.ok && second.appNo.endsWith("-0002")).toBe(true);
    });

    it("the photo is kept as a cleaned file, the addresses as picked and as one line", async () => {
      const r = await submit(id, child(seatA, {
        sameAddress: "", "permanent.division": "8", "permanent.district": "63", "permanent.upazila": "9063", "permanent.union": "0", "permanent.village": "Station Road", "permanent.postOffice": "Jamalpur", "permanent.postCode": "",
      }), "10.0.0.9", NOW);
      const row = await db.admissionApplication.findUniqueOrThrow({ where: { token: r.ok ? r.token : "" }, select: { photoKey: true, address: true, permanentAddress: true, presentPlace: true } });
      expect(row.photoKey).toMatch(new RegExp(`^schools/${S}/applications/[0-9a-f]{18}\\.webp$`));
      const photo = await getFileStore().get(row.photoKey!);
      expect(photo?.subarray(8, 12).toString("latin1")).toBe("WEBP"); // a WebP (T18.0)
      expect(row.address).toBe("চরপাড়া, ডাকঘর: Jamalpur - 2000, দিগপাইত, জামালপুর সদর, জামালপুর");
      expect(row.permanentAddress).toBe("Station Road, ডাকঘর: Jamalpur, জামালপুর");
      expect(row.presentPlace).toMatchObject({ upazila: 475, union: 4400 });
      // a union of another upazila is caught here (the browser only knew the upazila)
      const wrong = await submit(id, child(seatA, { "present.union": "1" }), "10.0.0.9", NOW);
      expect(wrong).toEqual({ ok: false, error: "fields", errors: { "present.union": "union" } });
      // a picture that isn't one
      const fake = await submit(id, child(seatA, { photo: "data:image/jpeg;base64,aGVsbG8=" }), "10.0.0.9", NOW);
      expect(fake).toEqual({ ok: false, error: "fields", errors: { photo: "photo" } });
    });

    it("one child once per circular", async () => {
      expect(await submit(id, child(seatB, { birthRegNo: "20201111111111111" }), null, NOW)).toMatchObject({ ok: false, error: "duplicate" });
    });

    it("a seat of another circular, or outside the dates, is refused", async () => {
      expect(await submit(id + 999, child(seatA), null, NOW)).toMatchObject({ ok: false, error: "seatId" });
      expect(await submit(id, child(seatA), null, new Date("2026-12-01"))).toMatchObject({ ok: false, error: "closed" });
      expect(await submit(id, child(seatA), null, new Date("2026-11-09T17:00:00Z"))).toMatchObject({ ok: false, error: "closed" });
    });

    it("a phone number applies a few times, then stops", async () => {
      for (let i = 0; i < APPLY_PER_PHONE; i++) expect((await submit(id, child(seatA, { phone: "01999000000" }), null, NOW)).ok).toBe(true);
      expect(await submit(id, child(seatA, { phone: "01999000000" }), null, NOW)).toMatchObject({ ok: false, error: "tooMany" });
    });

    it("the school's list filters by class, status and search", async () => {
      const all = await listApplications(sdb(), id, parseApplicationParams({}));
      expect(all.total).toBe(3 + APPLY_PER_PHONE); // + the one with the photo test
      expect((await listApplications(sdb(), id, parseApplicationParams({ class: String(seatB) }))).total).toBe(1);
      expect((await listApplications(sdb(), id, parseApplicationParams({ q: "01811000001" }))).rows.map((r) => r.phone)).toEqual(["01811000001"]);
      expect((await listApplications(sdb(), id, parseApplicationParams({ status: "PAID" }))).total).toBe(0);
    });

    it("once children applied: the class stays, its fee is fixed, the session too", async () => {
      const r = await saveCircular(sdb(), S, id, circular({ sessionId: sessionId, seats: [seat(classes[0], 45, "500.00", "LOTTERY")] }), actor);
      expect(r).toEqual({ ok: false, errors: { [`fee_${classes[0]}`]: "feeLocked", [`seats_${classes[1]}`]: "inUse" } });
      const ok = await saveCircular(sdb(), S, id, circular({ seats: [seat(classes[0], 45, "300.00", "EXAM"), seat(classes[1], 30, "0.00", "EXAM"), seat(classes[2], 10, "100.00", "LOTTERY")] }), actor);
      expect(ok.ok).toBe(true);
      expect((await getCircular(sdb(), id))?.seats.map((s) => [s.seats, s.selection, s.applied])).toEqual([[45, "EXAM", 2 + APPLY_PER_PHONE], [30, "EXAM", 1], [10, "LOTTERY", 0]]);
    });

    it("a stopped class, or one past its own dates, takes no more; the others still do", async () => {
      const c = await getCircular(sdb(), id);
      const third = c!.seats[2].id;
      expect(await setSeatOpen(sdb(), S, seatB, false, actor)).toBe(id);
      expect(await submit(id, child(seatB), null, NOW)).toMatchObject({ ok: false, error: "closed" });
      expect((await submit(id, child(third), null, NOW)).ok).toBe(true);
      await setSeatOpen(sdb(), S, seatB, true, actor);
      expect((await submit(id, child(seatB), null, NOW)).ok).toBe(true);
      const r = await saveCircular(sdb(), S, id, circular({ seats: [seat(classes[0], 45, "300.00", "EXAM"), seat(classes[1], 30, "0.00", "EXAM", { applyTo: "2026-11-12" }), seat(classes[2], 10, "100.00", "LOTTERY")] }), actor);
      expect(r.ok).toBe(true);
      expect(await submit(id, child(seatB), null, NOW)).toMatchObject({ ok: false, error: "closed" });
      expect((await db.auditLog.count({ where: { schoolId: S, entity: "AdmissionCircular", entityId: String(id), action: "UPDATE" } }))).toBeGreaterThanOrEqual(3);
    });

    it("no applications while the plan lacks the module or the school is suspended", async () => {
      expect(await admissionOnline(S, NOW)).toBe(true);
      await db.plan.update({ where: { id: planId }, data: { features: PLAN_FEATURES.filter((f) => f !== "admission") } });
      expect(await admissionOnline(S, NOW)).toBe(false);
      expect(await submit(id, child(seatA), null, NOW)).toMatchObject({ ok: false, error: "closed" });
      await db.plan.update({ where: { id: planId }, data: { features: [...PLAN_FEATURES] } });
      await db.school.update({ where: { id: S }, data: { status: "SUSPENDED" } });
      expect(await admissionOnline(S, NOW)).toBe(false);
      await db.school.update({ where: { id: S }, data: { status: "ACTIVE" } });
    });
  });

  describe("each class's own form", () => {
    let cid: number;
    let one: number;
    let nine: number;
    let eleven: number;
    let science: number;
    const ssc = { groupId: "", sscRoll: "123456", sscRegNo: "2015123456", sscBoard: "DHAKA", sscYear: "2026", sscGpa: "৪.৮৩" };

    beforeAll(async () => {
      const byOrder = async (order: number) => (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order }, select: { id: true } })).id;
      const [c1, c9, c11] = [await byOrder(4), await byOrder(12), await byOrder(14)];
      science = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Science" }, select: { id: true } })).id;
      ssc.groupId = String(science);
      const r = await saveCircular(sdb(), S, null, circular({
        title: "নিয়ম", ageOn: "2027-01-01",
        seats: [seat(c1, 40, "0.00", "LOTTERY", { minAge: 6, maxAge: 7 }), seat(c9, 40, "0.00", "EXAM"), seat(c11, 40, "0.00", "MERIT")],
      }), actor);
      cid = r.ok ? r.id : 0;
      await setCircularPublished(sdb(), S, cid, true, actor, new Date("2026-11-05"));
      const seats = (await getCircular(sdb(), cid))!.seats;
      [one, nine, eleven] = seats.map((s) => s.id);
    });

    it("SSC GPA merit only for classes that ask the SSC result", async () => {
      const c1 = (await getCircular(sdb(), cid))!.seats[0].classId;
      expect(await saveCircular(sdb(), S, null, circular({ seats: [seat(c1, 5, "0.00", "MERIT")] }), actor)).toEqual({ ok: false, errors: { [`selection_${c1}`]: "meritSsc" } });
    });

    it("class One: the age on the circular's day must fit; no previous school needed", async () => {
      expect(await submit(cid, child(one, { dateOfBirth: "2021-03-01", prevSchool: "", prevClass: "" }), null, NOW)).toMatchObject({ ok: false, error: "fields", errors: { dateOfBirth: "ageLimit" } }); // 5 on 1 Jan 2027
      expect(await submit(cid, child(one, { dateOfBirth: "2018-12-31", prevSchool: "", prevClass: "" }), null, NOW)).toMatchObject({ errors: { dateOfBirth: "ageLimit" } }); // 8
      expect((await submit(cid, child(one, { dateOfBirth: "2020-01-01", prevSchool: "", prevClass: "" }), null, NOW)).ok).toBe(true); // 7
    });

    it("class Nine: previous school and a group of this school", async () => {
      expect(await submit(cid, child(nine, { dateOfBirth: "2012-01-01", prevSchool: "", prevClass: "" }), null, NOW)).toMatchObject({ errors: { prevSchool: "required", prevClass: "required", groupId: "groupId" } });
      const theirs = await db.group.findFirstOrThrow({ where: { schoolId: other }, select: { id: true } });
      expect(await submit(cid, child(nine, { dateOfBirth: "2012-01-01" }), null, NOW, { groupId: String(theirs.id) })).toMatchObject({ errors: { groupId: "groupId" } });
      const ok = await submit(cid, child(nine, { dateOfBirth: "2012-01-01" }), null, NOW, { groupId: String(science), sscRoll: "999999" });
      expect(ok.ok).toBe(true);
      const copy = await applicationByToken(sdb(), ok.ok ? ok.token : "");
      expect(copy).toMatchObject({ groupId: science, sscRoll: null }); // what class 9 doesn't ask isn't kept
    });

    it("T10.9 class Nine Science: the elective and 4th subjects by the group's rule, kept as chosen", async () => {
      const c9 = (await getCircular(sdb(), cid))!.seats.find((x) => x.id === nine)!.classId;
      const subject = async (code: string, nameEn: string) => {
        await createSubject(sdb(), S, NewSubjectInput.parse({ kind: "SINGLE", nameBn: nameEn, nameEn, code, religion: "" }), actor);
        return (await db.subject.findFirstOrThrow({ where: { schoolId: S, code } })).id;
      };
      const [hm, bio, agri] = [await subject("126", "Higher Math"), await subject("138", "Biology"), await subject("134", "Agriculture")];
      for (const [id, only] of [[hm, ""], [bio, ""], [agri, "on"]] as const) {
        await addClassSubject(sdb(), S, ClassSubjectInput.parse({ classId: String(c9), subjectId: String(id), groupId: String(science), type: "OPTIONAL", fourthOnly: only, writtenFull: "100", writtenPass: "", mcqFull: "", mcqPass: "", practicalFull: "", practicalPass: "", sortOrder: "" }), actor);
      }
      await saveElectiveRule(sdb(), S, { classId: c9, groupId: science, pick: 2, fourthRequired: true }, actor);
      const apply = (_try: number, electiveSubjectIds: string, optionalSubjectId: string) =>
        submit(cid, child(nine, { dateOfBirth: "2012-01-01" }), null, NOW, { groupId: String(science), electiveSubjectIds, optionalSubjectId });
      expect(await apply(1, "", "")).toMatchObject({ ok: false, errors: { electiveSubjectIds: "subjectsRequired" } });
      expect(await apply(2, `${hm},${agri}`, String(agri))).toMatchObject({ ok: false, errors: { electiveSubjectIds: "fourthNeeds" } }); // the board's rule: Agriculture → Biology
      expect(await apply(3, `${hm},${bio},${agri}`, String(agri))).toMatchObject({ ok: false, errors: { electiveSubjectIds: "electiveCount" } });
      const ok = await apply(4, `${bio},${agri}`, String(agri));
      expect(ok.ok).toBe(true);
      const row = await db.admissionApplication.findUniqueOrThrow({ where: { token: ok.ok ? ok.token : "" }, select: { electiveSubjectIds: true, optionalSubjectId: true } });
      expect(row).toEqual({ electiveSubjectIds: [bio, agri], optionalSubjectId: agri });

      // T10.10: the office changes it by the same rules, logged with codes; counted on the dashboard; not after admission
      const app = await db.admissionApplication.findUniqueOrThrow({ where: { token: ok.ok ? ok.token : "" }, select: { id: true } });
      expect(await changeApplicationSubjects(sdb(), S, cid, app.id, { electiveSubjectIds: `${hm},${agri}`, optionalSubjectId: String(agri) }, actor)).toEqual({ ok: false, errors: { electiveSubjectIds: "fourthNeeds" } });
      expect(await changeApplicationSubjects(sdb(), S, cid, app.id, { electiveSubjectIds: `${hm},${bio}`, optionalSubjectId: String(hm) }, actor)).toEqual({ ok: true });
      const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "AdmissionApplication", entityId: String(app.id), action: "UPDATE" }, orderBy: { id: "desc" } });
      expect([log.before, log.after]).toEqual([{ subjects: "138, 134 (4th 134)" }, { subjects: "126, 138 (4th 126)" }]);
      expect((await subjectCounts(sdb(), cid)).find((x) => x.seatId === nine)?.subjects.map((x) => [x.code, x.main, x.fourth])).toEqual([["126", 0, 1], ["138", 1, 0]]);
      expect(await changeApplicationSubjects(forSchool(other), other, cid, app.id, { electiveSubjectIds: `${bio},${agri}`, optionalSubjectId: String(agri) }, actor)).toEqual({ ok: false, errors: { form: "notFound" } });
      await db.admissionApplication.update({ where: { id: app.id }, data: { status: "ADMITTED" } });
      expect(await changeApplicationSubjects(sdb(), S, cid, app.id, { electiveSubjectIds: `${bio},${agri}`, optionalSubjectId: String(agri) }, actor)).toEqual({ ok: false, errors: { form: "admitted" } });
    });

    it("class Eleven: the SSC result, checked", async () => {
      expect(await submit(cid, child(eleven, { dateOfBirth: "2010-01-01" }), null, NOW, { ...ssc, sscRoll: "12", sscBoard: "MARS", sscYear: "2019", sscGpa: "5.5" })).toMatchObject({
        errors: { sscRoll: "sscRoll", sscBoard: "sscBoard", sscYear: "sscYear", sscGpa: "sscGpa" },
      });
      const ok = await submit(cid, child(eleven, { dateOfBirth: "2010-01-01" }), null, NOW, ssc);
      expect(ok.ok).toBe(true);
      expect(await applicationByToken(sdb(), ok.ok ? ok.token : "")).toMatchObject({ sscRoll: "123456", sscBoard: "DHAKA", sscYear: 2026, sscGpa: "4.83", group: { nameEn: "Science" } });
    });
  });

  it("a draft nobody applied to can be deleted", async () => {
    const r = await saveCircular(sdb(), S, null, circular({ title: "ভুল" }), actor);
    const did = r.ok ? r.id : 0;
    expect(await deleteCircular(sdb(), S, did, actor)).toEqual({ ok: true });
    expect(await getCircular(sdb(), did)).toBeNull();
  });
});
