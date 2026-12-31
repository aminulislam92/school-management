// npm run test:db — T28 "তথ্য সংগ্রহ": a class's form on and off, families sending and correcting,
// the office approving into real students, and what must be refused.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { APPLICATION_FILLER, TEST_PHOTO } from "@/server/admission/application-fixture";
import { forSchool } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { NewSchoolInput } from "@/server/super/school-schema";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { createSchool } from "@/server/super/schools";
import { approveEntries, canCorrect, classForms, decideEntry, entryByToken, entryById, findEntry, formByCode, formById, listEntries, rejectEntries, renewFormCode, setClassForm, setDeviceLimit, setPhoneCheck, submitEntry, updateEntry } from "./entries";
import { ENTRY_PER_DEVICE_DAY, ENTRY_PER_PHONE } from "./entry-guard";
import { requestEntryCode, verifyEntryCode } from "./entry-phone";
import { ENTRY_KEYS, type EntryValues } from "./entry-schema";

const run = Date.now().toString(36);
const NOW = new Date("2026-11-15T06:00:00Z");
let S: number, other: number, actor: number, planId: number, sessionId: number;
let six: number, nine: number, a: number, b: number, nineA: number;
const sdb = () => forSchool(S);

async function makeSchool(code: string) {
  const r = await createSchool(
    NewSchoolInput.parse({
      code, nameBn: "তথ্য স্কুল", nameEn: "Entry School", eiin: "", board: "", levels: ["PRIMARY", "SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@school.test`, adminPhone: "",
    }),
    actor, new Date("2026-11-01T00:00:00Z"),
  );
  if (!r.ok) throw new Error("setup");
  return r.schoolId;
}
const section = async (classId: number, name: string) => (await db.section.create({ data: { schoolId: S, classId, name } })).id;

let n = 0;
const child = (o: Partial<EntryValues> = {}): EntryValues => {
  n++;
  const filler = Object.fromEntries(Object.entries(APPLICATION_FILLER).filter(([k]) => (ENTRY_KEYS as readonly string[]).includes(k)));
  return {
    ...(Object.fromEntries(ENTRY_KEYS.map((k) => [k, ""])) as EntryValues), ...filler,
    sectionId: String(a), roll: String(n), nameBn: "রাহিম", nameEn: "Rahim", dateOfBirth: "2014-03-01", gender: "MALE", religion: "ISLAM",
    fatherName: "করিম", motherName: "সালমা", guardianRelation: "FATHER", phone: `0171${String(n).padStart(7, "0")}`, ...o,
  };
};
const family = { family: true, ip: null } as const;
const formOf = async (classId: number) => (await formById(sdb(), (await classForms(sdb(), { id: sessionId, type: "SCHOOL" })).find((c) => c.id === classId)!.form!.id))!;
const on = (classId: number, o: { isOpen?: boolean; closesOn?: string | null } = {}) => setClassForm(sdb(), S, { sessionId, classId, isOpen: true, closesOn: null, ...o }, actor);
async function sent(o: Partial<EntryValues> = {}, photo = "") {
  const r = await submitEntry(sdb(), S, await formOf(six), child(o), photo, family, NOW);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
}

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `EN ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `en-${run}@x.test` } })).id;
  S = await makeSchool(`en-${run}`);
  other = await makeSchool(`en2-${run}`);
  sessionId = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, type: "SCHOOL" } })).id;
  const classes = await db.schoolClass.findMany({ where: { schoolId: S, isActive: true }, orderBy: { order: "asc" }, select: { id: true, hasGroups: true, level: true } });
  six = classes.find((c) => c.level === "SECONDARY" && !c.hasGroups)!.id;
  nine = classes.find((c) => c.hasGroups)!.id;
  [a, b, nineA] = [await section(six, "ক"), await section(six, "খ"), await section(nine, "ক")];
}, 60_000);

afterAll(async () => {
  for (const id of [S, other]) {
    const where = { schoolId: id };
    const keys = (await db.storedFile.findMany({ where, select: { key: true } })).map((f) => f.key);
    for (const k of keys) await getFileStore().delete(k).catch(() => {});
    await db.storedFile.deleteMany({ where });
    await db.entryPhoneCode.deleteMany({ where });
    await db.studentEntry.deleteMany({ where });
    await db.studentEntryForm.deleteMany({ where });
    await db.smsMessage.deleteMany({ where });
    await db.smsCreditTransaction.deleteMany({ where });
    await db.enrollmentSubject.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.guardian.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.section.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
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
    await db.subject.deleteMany({ where: { ...where, paperOfId: { not: null } } });
    await db.subject.deleteMany({ where });
    await db.group.deleteMany({ where });
    await db.schoolClass.deleteMany({ where });
    await db.schoolSetting.deleteMany({ where });
    await db.school.delete({ where: { id } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
}, 60_000);

describe("the office switches a class on and off", () => {
  it("every class is listed; only one with a section can be on; the link is made once", async () => {
    const rows = await classForms(sdb(), { id: sessionId, type: "SCHOOL" });
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.every((r) => r.form === null)).toBe(true);
    const bare = rows.find((r) => r.sections === 0)!;
    expect(await on(bare.id)).toEqual({ ok: false, error: "noSection" });
    expect(await on(six)).toEqual({ ok: true });
    const code = (await formOf(six)).code;
    await on(six, { isOpen: false });
    await on(six);
    expect((await formOf(six)).code).toBe(code);
    expect((await formByCode(sdb(), code))?.classId).toBe(six);
    expect(await formByCode(forSchool(other), code)).toBeNull();
  });

  it("another school's class is refused", async () => {
    const theirs = await db.schoolClass.findFirstOrThrow({ where: { schoolId: other }, select: { id: true } });
    expect(await on(theirs.id)).toEqual({ ok: false, error: "class" });
  });

  it("off, or past the last day: families can't send, the office still can", async () => {
    await on(six, { closesOn: "2026-11-14" });
    expect(await submitEntry(sdb(), S, await formOf(six), child(), "", family, NOW)).toEqual({ ok: false, error: "closed" });
    await on(six, { isOpen: false });
    expect(await submitEntry(sdb(), S, await formOf(six), child(), "", family, NOW)).toEqual({ ok: false, error: "closed" });
    expect((await submitEntry(sdb(), S, await formOf(six), child(), "", { userId: actor }, NOW)).ok).toBe(true);
    await on(six);
  });

  it("a new link: the old one is dead", async () => {
    const old = (await formOf(six)).code;
    expect(await renewFormCode(sdb(), S, (await formOf(six)).id, actor)).toEqual({ ok: true });
    expect(await formByCode(sdb(), old)).toBeNull();
    expect(await renewFormCode(forSchool(other), other, (await formOf(six)).id, actor)).toEqual({ ok: false, error: "notFound" });
  });
});

describe("families", () => {
  it("send, find by number and mobile, correct; no birth registration or photo needed", async () => {
    const v = child();
    const r = await submitEntry(sdb(), S, await formOf(six), v, "", family, NOW);
    if (!r.ok) throw new Error();
    expect(await findEntry(sdb(), String(r.entryNo), v.phone)).toBe(r.token);
    expect(await findEntry(sdb(), String(r.entryNo), "01999999999")).toBeNull();
    expect(await entryByToken(forSchool(other), r.token)).toBeNull();
    expect((await updateEntry(sdb(), S, { token: r.token }, { ...v, nameBn: "রহিম মিয়া" }, "", { family: true }, NOW)).ok).toBe(true);
    expect((await entryByToken(sdb(), r.token))?.nameBn).toBe("রহিম মিয়া");
  });

  it("the same child twice, a section of another class, wrong boxes", async () => {
    const v = child({ birthRegNo: "20141234567890123" });
    expect((await submitEntry(sdb(), S, await formOf(six), v, "", family, NOW)).ok).toBe(true);
    expect(await submitEntry(sdb(), S, await formOf(six), { ...v, roll: "88" }, "", family, NOW)).toMatchObject({ error: "duplicate" });
    const w = child();
    expect((await submitEntry(sdb(), S, await formOf(six), w, "", family, NOW)).ok).toBe(true);
    expect(await submitEntry(sdb(), S, await formOf(six), w, "", family, NOW)).toMatchObject({ error: "duplicate" });
    expect(await submitEntry(sdb(), S, await formOf(six), child({ sectionId: String(nineA) }), "", family, NOW)).toMatchObject({ ok: false, error: "fields" });
    expect(await submitEntry(sdb(), S, await formOf(six), child({ "present.union": "1" }), "", family, NOW)).toMatchObject({ errors: { "present.union": "union" } });
    expect(await submitEntry(sdb(), S, await formOf(six), child(), "data:image/jpeg;base64,AAAA", family, NOW)).toMatchObject({ errors: { photo: "photo" } });
  });

  it("class nine asks the group and the English names", async () => {
    await on(nine);
    const f = await formOf(nine);
    const bare = child({ sectionId: String(nineA), dateOfBirth: "2011-03-01", fatherNameEn: "" });
    expect(await submitEntry(sdb(), S, f, bare, "", family, NOW)).toMatchObject({ errors: { groupId: "groupId", fatherNameEn: "nameEn" } });
  });

  it("closed form: what is waiting can't be changed, what was sent back can", async () => {
    const v = child();
    const r = await submitEntry(sdb(), S, await formOf(six), v, "", family, NOW);
    if (!r.ok) throw new Error();
    await on(six, { isOpen: false });
    expect(await updateEntry(sdb(), S, { token: r.token }, v, "", { family: true }, NOW)).toMatchObject({ error: "closed" });
    const f = await formOf(six);
    expect(await decideEntry(sdb(), S, f.id, r.id, "RETURNED", "  ", actor, NOW)).toEqual({ ok: false, error: "note" });
    expect(await decideEntry(sdb(), S, f.id, r.id, "RETURNED", "নামের বানান দেখুন", actor, NOW)).toEqual({ ok: true });
    const e = (await entryByToken(sdb(), r.token))!;
    expect([e.status, e.note, canCorrect(e, NOW)]).toEqual(["RETURNED", "নামের বানান দেখুন", true]);
    expect((await updateEntry(sdb(), S, { token: r.token }, v, "", { family: true }, NOW)).ok).toBe(true);
    expect(await entryByToken(sdb(), r.token)).toMatchObject({ status: "PENDING", note: null });
    await on(six);
  });

  it("a school that is view-only or suspended takes nothing", async () => {
    await db.school.update({ where: { id: S }, data: { status: "SUSPENDED" } });
    expect(await submitEntry(sdb(), S, await formOf(six), child(), "", family, NOW)).toEqual({ ok: false, error: "closed" });
    await db.school.update({ where: { id: S }, data: { status: "ACTIVE" } });
  });
});

describe("the office approves", () => {
  it("a student with the guardian, the roll, the photo; once only", async () => {
    const r = await sent({ roll: "৫১" }, TEST_PHOTO);
    const f = await formOf(six);
    const pick = [{ id: r.id, sectionId: String(a), roll: "51" }];
    const [first, second] = await Promise.all([approveEntries(sdb(), S, f, pick, actor, NOW), approveEntries(sdb(), S, f, pick, actor, NOW)]);
    expect([first[0].ok, second[0].ok].filter(Boolean)).toHaveLength(1);
    const e = (await entryById(sdb(), f.id, r.id))!;
    expect(e.status).toBe("APPROVED");
    const s = await db.student.findUniqueOrThrow({ where: { id: e.studentId! }, include: { enrollments: true, guardians: { include: { guardian: true } } } });
    expect(s.enrollments).toMatchObject([{ sessionId, sectionId: a, roll: 51 }]);
    expect(s.guardians[0]).toMatchObject({ isPrimary: true, relation: "FATHER" });
    expect(s.photoUrl).toMatch(/\/students\//);
    expect(s.photoUrl).not.toBe(e.photoKey);
    expect(s.birthRegNo).toBeNull();
    expect(await updateEntry(sdb(), S, { token: r.token }, child(), "", { family: true }, NOW)).toMatchObject({ error: "decided" });
    expect(await submitEntry(sdb(), S, f, child({ roll: "51" }), "", family, NOW)).toMatchObject({ errors: { roll: "rollTaken" } });
  });

  it("two with one roll: flagged; the office changes one; brothers share the guardian", async () => {
    const x = await sent({ roll: "61", phone: "01811111111" });
    const y = await sent({ roll: "61", phone: "01811111111", nameBn: "সুমন", nameEn: "Sumon", dateOfBirth: "2013-01-01" });
    const f = await formOf(six);
    const list = await listEntries(sdb(), f, { status: "PENDING", sectionId: a, q: "" });
    expect(list.filter((e) => e.flags.includes("rollTwice")).map((e) => e.id).sort()).toEqual([x.id, y.id].sort());
    const out = await approveEntries(sdb(), S, f, [{ id: x.id, sectionId: String(a), roll: "61" }, { id: y.id, sectionId: String(a), roll: "61" }], actor, NOW);
    expect(out.map((o) => (o.ok ? "ok" : o.error))).toEqual(["ok", "rollTaken"]);
    expect((await listEntries(sdb(), f, { status: "PENDING", sectionId: a, q: "Sumon" }))[0].flags).toContain("rollTaken");
    expect((await approveEntries(sdb(), S, f, [{ id: y.id, sectionId: String(b), roll: "1" }], actor, NOW))[0].ok).toBe(true);
    expect(await entryById(sdb(), f.id, y.id)).toMatchObject({ sectionId: b, roll: 1 });
    expect(await db.guardian.count({ where: { schoolId: S, phone: "01811111111" } })).toBe(1);
  });

  it("turned away and taken back; another school or another class's form can't", async () => {
    const r = await sent();
    const f = await formOf(six);
    expect(await decideEntry(forSchool(other), other, f.id, r.id, "REJECTED", "x", actor, NOW)).toEqual({ ok: false, error: "entryTaken" });
    expect(await approveEntries(sdb(), S, await formOf(nine), [{ id: r.id, sectionId: String(nineA), roll: "1" }], actor, NOW)).toEqual([]);
    expect((await approveEntries(sdb(), S, f, [{ id: r.id, sectionId: String(nineA), roll: "1" }], actor, NOW))[0]).toMatchObject({ ok: false, error: "section" });
    expect(await decideEntry(sdb(), S, f.id, r.id, "REJECTED", "অন্য স্কুলের", actor, NOW)).toEqual({ ok: true });
    expect((await approveEntries(sdb(), S, f, [{ id: r.id, sectionId: String(a), roll: "1" }], actor, NOW))[0]).toMatchObject({ ok: false });
    expect(await decideEntry(sdb(), S, f.id, r.id, "PENDING", "", actor, NOW)).toEqual({ ok: true });
  });

  it("counts per class", async () => {
    const row = (await classForms(sdb(), { id: sessionId, type: "SCHOOL" })).find((c) => c.id === six)!;
    expect(row.counts.APPROVED).toBe(3);
    expect(row.enrolled).toBe(3);
    expect(row.counts.PENDING).toBeGreaterThan(3);
  });
});

// ── T28.9: keeping rubbish out ─────────────────────────────────────────

describe("guarding the form (T28.9)", () => {
  const send = async (o: Partial<EntryValues>, by: Parameters<typeof submitEntry>[5]) => submitEntry(sdb(), S, await formOf(six), child(o), "", by, NOW);
  const fromPhone = (device: string, proof?: string) => ({ family: true, ip: null, device, proof }) as const;

  it("one phone sends at most a few a day; the office's paper forms have no such limit", async () => {
    const device = `dev-a-${run}-0000000`;
    for (let i = 0; i < ENTRY_PER_DEVICE_DAY; i++) expect((await send({ roll: String(300 + i) }, fromPhone(device))).ok).toBe(true);
    expect(await send({ roll: "320" }, fromPhone(device))).toEqual({ ok: false, error: "tooManyDevice" });
    expect((await send({ roll: "321" }, { userId: actor })).ok).toBe(true);
    expect((await send({ roll: "322" }, fromPhone(`dev-b-${run}-0000000`))).ok).toBe(true);
  });

  it("many from one phone and odd names are flagged; the office sees just that phone's and rejects them together", async () => {
    const f = await formOf(six);
    const device = `dev-a-${run}-0000000`;
    const odd = await send({ roll: "330", nameEn: "asdf asdf" }, fromPhone(`dev-c-${run}-0000000`));
    const mine = await listEntries(sdb(), f, { status: "PENDING", sectionId: null, q: "", device });
    expect(mine).toHaveLength(ENTRY_PER_DEVICE_DAY);
    expect(mine.every((r) => r.flags.includes("manyFromDevice"))).toBe(true);
    const all = await listEntries(sdb(), f, { status: "PENDING", sectionId: null, q: "" });
    expect(all.find((r) => odd.ok && r.id === odd.id)?.flags).toContain("oddName");
    expect(all.find((r) => r.roll === 322)?.flags).not.toContain("manyFromDevice");

    expect(await rejectEntries(sdb(), S, f.id, mine.map((r) => r.id), " ", actor, NOW)).toEqual({ ok: false, error: "note" });
    expect(await rejectEntries(sdb(), S, f.id, [], "x", actor, NOW)).toEqual({ ok: false, error: "nobody" });
    expect(await rejectEntries(sdb(), S, f.id, mine.map((r) => r.id), "ভুয়া", actor, NOW)).toEqual({ ok: true, rejected: ENTRY_PER_DEVICE_DAY });
    expect(await listEntries(sdb(), f, { status: "PENDING", sectionId: null, q: "", device })).toHaveLength(0);
    expect(await db.auditLog.count({ where: { schoolId: S, action: "REJECT", entityId: { in: mine.map((r) => String(r.id)) } } })).toBe(ENTRY_PER_DEVICE_DAY);
    expect((await entryById(sdb(), f.id, mine[0].id))?.note).toBe("ভুয়া");
    // already decided: not counted again
    expect(await rejectEntries(sdb(), S, f.id, mine.map((r) => r.id), "ভুয়া", actor, NOW)).toEqual({ ok: true, rejected: 0 });
  });

  it("one mobile has a few children at most; a rejected one doesn't count", async () => {
    const phone = "01922222222";
    const sentIds: number[] = [];
    for (let i = 0; i < ENTRY_PER_PHONE; i++) {
      const r = await send({ roll: String(340 + i), phone }, fromPhone(`dev-p${i}-${run}-000000`));
      if (!r.ok) throw new Error(JSON.stringify(r));
      sentIds.push(r.id);
    }
    expect(await send({ roll: "350", phone }, fromPhone(`dev-p9-${run}-000000`))).toEqual({ ok: false, error: "tooManyPhone" });
    await rejectEntries(sdb(), S, (await formOf(six)).id, [sentIds[0]], "দুবার", actor, NOW);
    expect((await send({ roll: "350", phone }, fromPhone(`dev-p9-${run}-000000`))).ok).toBe(true);
  });

  it("with the mobile check on: a code by SMS, a proof, then the send", async () => {
    process.env.AUTH_SECRET ||= "test-secret-for-entries";
    const f0 = await formOf(six);
    await setPhoneCheck(sdb(), S, f0.id, true, actor);
    const f = await formOf(six);
    expect(f.phoneCheck).toBe(true);
    const phone = "01633333333";
    expect(await send({ roll: "360", phone }, fromPhone(`dev-q-${run}-0000000`))).toMatchObject({ ok: false, errors: { phone: "phoneCode" } });

    await db.schoolSetting.update({ where: { schoolId: S }, data: { smsCreditBalance: 0 } });
    expect(await requestEntryCode(sdb(), S, f, phone, "1.1.1.1", new Date(NOW.getTime() - 120_000))).toEqual({ ok: false, error: "credits" });
    await db.schoolSetting.update({ where: { schoolId: S }, data: { smsCreditBalance: 10 } });
    const later = NOW;
    const asked = await requestEntryCode(sdb(), S, f, phone, "1.1.1.1", later);
    expect(asked).toMatchObject({ ok: true, phone });
    expect(await requestEntryCode(sdb(), S, f, phone, "1.1.1.1", new Date(later.getTime() + 5_000))).toMatchObject({ ok: false, error: "wait" });
    const sms = await db.smsMessage.findFirstOrThrow({ where: { schoolId: S, to: phone }, orderBy: { id: "desc" } });
    const code = (sms.body.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).match(/\d{6}/) ?? [""])[0];
    expect(code).toMatch(/^\d{6}$/);
    expect(await verifyEntryCode(sdb(), S, f, phone, "000000" === code ? "111111" : "000000", later)).toEqual({ ok: false, error: "invalid" });
    const ok = await verifyEntryCode(sdb(), S, f, phone, code, later);
    if (!ok.ok) throw new Error("code");
    expect(await verifyEntryCode(sdb(), S, f, phone, code, later)).toEqual({ ok: false, error: "invalid" }); // used once
    const r = await send({ roll: "360", phone }, fromPhone(`dev-q-${run}-0000000`, ok.proof));
    expect(r.ok).toBe(true);
    // the proof is for that number only; a sister can come with the same proof
    expect(await send({ roll: "361", phone: "01644444444" }, fromPhone(`dev-q-${run}-0000000`, ok.proof))).toMatchObject({ errors: { phone: "phoneCode" } });
    expect((await send({ roll: "362", phone, nameBn: "রিমা", nameEn: "Rima", gender: "FEMALE" }, fromPhone(`dev-q-${run}-0000000`, ok.proof))).ok).toBe(true);
    // correcting with another number needs a proof too; the same number doesn't
    if (!r.ok) throw new Error();
    const e = (await entryById(sdb(), f.id, r.id))!;
    const values = { ...child({ roll: "360", phone }), nameBn: "রাহিম উদ্দিন" };
    expect((await updateEntry(sdb(), S, { token: e.token }, values, "", { family: true }, NOW)).ok).toBe(true);
    expect(await updateEntry(sdb(), S, { token: e.token }, { ...values, phone: "01655555555" }, "", { family: true }, NOW)).toMatchObject({ errors: { phone: "phoneCode" } });
    await setPhoneCheck(sdb(), S, f.id, false, actor);
    expect(await requestEntryCode(sdb(), S, (await formOf(six)), phone, null, NOW)).toEqual({ ok: false, error: "off" });
  });
});

describe("parents' English names in every class (T28.10)", () => {
  it("a new send from class six needs them; one sent before without them can still be approved", async () => {
    const f = await formOf(six);
    expect(await submitEntry(sdb(), S, f, child({ roll: "400", fatherNameEn: "", motherNameEn: "" }), "", { userId: actor }, NOW)).toMatchObject({ errors: { fatherNameEn: "nameEn", motherNameEn: "nameEn" } });
    const r = await submitEntry(sdb(), S, f, child({ roll: "401" }), "", { userId: actor }, NOW);
    if (!r.ok) throw new Error(JSON.stringify(r));
    // as an entry sent before the change: no English names in what was typed
    const e = await db.studentEntry.findUniqueOrThrow({ where: { id: r.id }, select: { values: true } });
    await db.studentEntry.update({ where: { id: r.id }, data: { values: { ...(e.values as object), fatherNameEn: "", motherNameEn: "" } } });
    const out = await approveEntries(sdb(), S, f, [{ id: r.id, sectionId: String(a), roll: "401" }], actor, NOW);
    expect(out[0]).toMatchObject({ ok: true });
  });
});

describe("a class teacher filling the class on one phone (T28.11)", () => {
  it("the class's own limit decides, and its flag follows it", async () => {
    const f0 = await formOf(six);
    expect(await setDeviceLimit(sdb(), S, f0.id, 0, actor)).toEqual({ ok: false, error: "limit" });
    expect(await setDeviceLimit(sdb(), S, f0.id, 8, actor)).toEqual({ ok: true });
    const f = await formOf(six);
    expect(f.perDeviceDay).toBe(8);
    const device = `dev-t-${run}-0000000`;
    const by = { family: true, ip: null, device } as const;
    for (let i = 0; i < 8; i++) {
      const r = await submitEntry(sdb(), S, f, child({ roll: String(500 + i), phone: `0181${run.slice(-3).replace(/\D/g, "0").padStart(3, "0")}${String(1000 + i)}` }), "", by, NOW);
      expect(r.ok, JSON.stringify(r)).toBe(true);
    }
    expect(await submitEntry(sdb(), S, f, child({ roll: "520" }), "", by, NOW)).toEqual({ ok: false, error: "tooManyDevice" });
    // 8 from one phone on a class that allows 8: not flagged
    const rows = await listEntries(sdb(), f, { status: "PENDING", sectionId: null, q: "", device });
    expect(rows).toHaveLength(8);
    expect(rows.some((r) => r.flags.includes("manyFromDevice"))).toBe(false);
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "StudentEntryForm", entityId: String(f.id), action: "UPDATE" } })).toBeGreaterThan(0);
    await setDeviceLimit(sdb(), S, f.id, 5, actor);
    const back = await listEntries(sdb(), await formOf(six), { status: "PENDING", sectionId: null, q: "", device });
    expect(back.every((r) => r.flags.includes("manyFromDevice"))).toBe(true);
  });
});
