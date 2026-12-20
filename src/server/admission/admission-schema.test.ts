import { describe, expect, it } from "vitest";
import { ageOn, applicationBarcodeText, applySteps, appNo, checkStep, stepOf, circularPhase, circularWindow, classRules, formNeeds, isBot, normalizeAppNo, overallPhase, parseApplicationForm, parseCircularForm, parseFee, seatPhase, type RawExtras } from "./admission-schema";
import { APPLICATION_FILLER } from "./application-fixture";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("fee", () => {
  it("reads taka with Bangla digits and commas", () => {
    expect(parseFee("৫০০")).toBe("500.00");
    expect(parseFee("1,200.5")).toBe("1200.50");
    expect(parseFee("")).toBe("0.00");
    expect(parseFee("0")).toBe("0.00");
  });
  it("refuses nonsense and too much", () => {
    expect(parseFee("abc")).toBeNull();
    expect(parseFee("-5")).toBeNull();
    expect(parseFee("10001")).toBeNull();
    expect(parseFee("1.234")).toBeNull();
  });
});

describe("circular form", () => {
  const base = { title: "২০২৭ ভর্তি", sessionId: "4", applyFrom: "2026-11-10", applyTo: "2026-11-30", notes: " বয়স ৫+ \r\n" };
  it("keeps only classes with seats", () => {
    const r = parseCircularForm(form({ ...base, seats_1: "৪০", fee_1: "300", selection_1: "LOTTERY", seats_2: "", fee_2: "500", seats_3: "0", seats_4: "60", selection_4: "EXAM" }), [1, 2, 3, 4]);
    expect(r).toEqual({
      ok: true,
      data: { sessionId: 4, title: "২০২৭ ভর্তি", notes: "বয়স ৫+", applyFrom: "2026-11-10", applyTo: "2026-11-30", ageOn: null, seats: [{ classId: 1, seats: 40, fee: "300.00", selection: "LOTTERY", isOpen: true, applyFrom: null, applyTo: null, minAge: null, maxAge: null }, { classId: 4, seats: 60, fee: "0.00", selection: "EXAM", isOpen: true, applyFrom: null, applyTo: null, minAge: null, maxAge: null }] },
    });
  });
  it("ignores fields for classes the form didn't show", () => {
    const r = parseCircularForm(form({ ...base, seats_1: "10", seats_99: "10" }), [1]);
    expect(r.ok && r.data.seats.map((s) => s.classId)).toEqual([1]);
  });
  it("explains each mistake", () => {
    const r = parseCircularForm(form({ title: "x", sessionId: "", applyFrom: "2026-11-30", applyTo: "2026-11-10", seats_1: "-3", seats_2: "5", fee_2: "x", selection_2: "COIN" }), [1, 2]);
    expect(r).toEqual({ ok: false, errors: { title: "required", sessionId: "required", applyTo: "beforeFrom", seats_1: "seats", fee_2: "fee", selection_2: "selection" } });
  });
  it("a class can be stopped and have its own dates inside the circular's", () => {
    const r = parseCircularForm(form({ ...base, seats_1: "10", status_1: "CLOSED", seats_2: "10", from_2: "2026-11-15", to_2: "2026-11-20" }), [1, 2]);
    expect(r.ok && r.data.seats.map((s) => [s.isOpen, s.applyFrom, s.applyTo])).toEqual([[false, null, null], [true, "2026-11-15", "2026-11-20"]]);
    const bad = parseCircularForm(form({ ...base, seats_1: "10", from_1: "2026-11-01", to_1: "2026-12-05", seats_2: "10", from_2: "2026-11-20", to_2: "2026-11-15", seats_3: "5", to_3: "x" }), [1, 2, 3]);
    expect(bad).toEqual({ ok: false, errors: { from_1: "outside", to_1: "outside", to_2: "beforeFrom", to_3: "date" } });
  });
  it("age limits per class and the day they are counted on", () => {
    const r = parseCircularForm(form({ ...base, ageOn: "2027-01-01", seats_1: "10", minAge_1: "৬", maxAge_1: "7", seats_2: "5", maxAge_2: "12" }), [1, 2]);
    expect(r.ok && [r.data.ageOn, r.data.seats.map((s) => [s.minAge, s.maxAge])]).toEqual(["2027-01-01", [[6, 7], [null, 12]]]);
    const bad = parseCircularForm(form({ ...base, ageOn: "x", seats_1: "10", minAge_1: "8", maxAge_1: "6", seats_2: "5", minAge_2: "40" }), [1, 2]);
    expect(bad).toEqual({ ok: false, errors: { ageOn: "date", maxAge_1: "ageOrder", minAge_2: "age" } });
  });
  it("needs at least one class", () => {
    expect(parseCircularForm(form(base), [1, 2])).toEqual({ ok: false, errors: { seats: "noSeats" } });
  });
});

describe("dates and phases", () => {
  const w = circularWindow("2026-11-10", "2026-11-30");
  it("opens at the start of the first Dhaka day, closes at the end of the last", () => {
    expect(w.applyFrom.toISOString()).toBe("2026-11-09T18:00:00.000Z");
    expect(w.applyTo.toISOString()).toBe("2026-11-30T17:59:59.999Z");
  });
  it("draft, upcoming, open, closed", () => {
    const pub = { ...w, publishedAt: new Date("2026-11-01") };
    expect(circularPhase({ ...w, publishedAt: null }, new Date("2026-11-15"))).toBe("draft");
    expect(circularPhase(pub, new Date("2026-11-09T17:59:59Z"))).toBe("upcoming");
    expect(circularPhase(pub, new Date("2026-11-09T18:00:00Z"))).toBe("open");
    expect(circularPhase(pub, new Date("2026-11-30T17:59:59Z"))).toBe("open");
    expect(circularPhase(pub, new Date("2026-11-30T18:00:00Z"))).toBe("closed");
  });
});

describe("each class's phase", () => {
  const c = { ...circularWindow("2026-11-10", "2026-11-30"), publishedAt: new Date("2026-11-01") };
  const plain = { isOpen: true, applyFrom: null, applyTo: null, minAge: null, maxAge: null };
  const early = { isOpen: true, ...circularWindow("2026-11-10", "2026-11-15") };
  const stopped = { isOpen: false, applyFrom: null, applyTo: null };
  const at = new Date("2026-11-20T06:00:00Z");
  it("own dates narrow it; a stopped class says so while others run", () => {
    expect(seatPhase(c, plain, at)).toBe("open");
    expect(seatPhase(c, early, at)).toBe("closed");
    expect(seatPhase(c, stopped, at)).toBe("stopped");
    expect(seatPhase(c, stopped, new Date("2026-12-05"))).toBe("closed");
    expect(seatPhase({ ...c, publishedAt: null }, stopped, at)).toBe("draft");
  });
  it("the circular is open while any class is", () => {
    expect(overallPhase(c, [early, plain], at)).toBe("open");
    expect(overallPhase(c, [early, stopped], at)).toBe("closed");
    const later = { isOpen: true, ...circularWindow("2026-11-25", "2026-11-30") };
    expect(overallPhase(c, [early, later], at)).toBe("upcoming");
  });
});

describe("application numbers", () => {
  it("year of the session and a padded count", () => {
    expect(appNo("2027", 12)).toBe("2027-0012");
    expect(appNo("2027-28", 3)).toBe("2027-0003");
    expect(appNo("2027", 12345)).toBe("2027-12345");
  });
  it("what a parent types is understood", () => {
    expect(normalizeAppNo("২০২৭-০০১২")).toBe("2027-0012");
    expect(normalizeAppNo(" 2027-12 ")).toBe("2027-0012");
    expect(normalizeAppNo("20270012")).toBe("2027-0012");
    expect(normalizeAppNo("abc")).toBeNull();
    // the printed form's barcode, as a scanner types it
    expect(applicationBarcodeText("2027-0012")).toBe("820270012");
    expect(normalizeAppNo("820270012")).toBe("2027-0012");
    expect(normalizeAppNo(applicationBarcodeText("2027-12345"))).toBe("2027-12345");
  });
});

describe("application form", () => {
  const NOW = new Date("2026-11-07T06:00:00Z");
  const good = {
    seatId: "7", nameBn: "রাহিম উদ্দিন", nameEn: "  Rahim   Uddin ", dateOfBirth: "2020-03-01", gender: "MALE", religion: "ISLAM", birthRegNo: "২০২০ ১২৩৪ ৫৬৭৮ ৯০১২ ৩",
    prevSchool: "", prevClass: "", fatherName: "করিম উদ্দিন", motherName: "সালমা বেগম", guardianRelation: "FATHER", phone: "০১৭১১-২২৩৩৪৪", ...APPLICATION_FILLER,
  };
  it("cleans what a parent typed", () => {
    const r = parseApplicationForm(form(good), NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ seatId: 7, nameEn: "Rahim Uddin", birthRegNo: "20201234567890123", phone: "01711223344", prevSchool: null });
  });
  it("needs the birth registration number and a believable age", () => {
    const r = parseApplicationForm(form({ ...good, birthRegNo: "", dateOfBirth: "2025-12-01", phone: "123" }), NOW);
    expect(r).toEqual({ ok: false, errors: { birthRegNo: "birthRegNoRequired", phone: "phone", dateOfBirth: "age" } });
  });
  it("a Bangla name in Bangla letters, the class picked", () => {
    const r = parseApplicationForm(form({ ...good, nameBn: "Rahim", seatId: "" }), NOW);
    expect(!r.ok && r.errors).toMatchObject({ nameBn: "nameBnScript", seatId: "seatId" });
  });
  it("the parents in full: what doesn't apply is dropped", () => {
    const r = parseApplicationForm(form({
      ...good, fatherNameEn: " md.  karim uddin ", fatherPhone: "01811000000", fatherNid: "১২৩৪ ৫৬৭ ৮৯০", fatherOccupation: "কৃষক",
      motherDead: "on", motherPhone: "01911000000", motherNid: "1234567890", motherOccupation: "গৃহিণী",
    }), NOW);
    expect(r.ok && r.data).toMatchObject({
      fatherNameEn: "md. karim uddin", fatherPhone: null /* the guardian: his number is `phone` */, fatherNid: "1234567890", fatherOccupation: "কৃষক", fatherDead: false,
      motherDead: true, motherPhone: null, motherNid: null, motherOccupation: null, guardianName: null, guardianLabel: null,
    });
  });
  it("a parent who died can't be the guardian; someone else needs a name, who they are, NID and work", () => {
    const dead = parseApplicationForm(form({ ...good, fatherDead: "on" }), NOW);
    expect(!dead.ok && dead.errors).toEqual({ guardianRelation: "deadGuardian" });
    const other = parseApplicationForm(form({ ...good, guardianRelation: "OTHER", fatherNameEn: "করিম" }), NOW);
    expect(!other.ok && other.errors).toEqual({ fatherNameEn: "nameEnScript", guardianName: "personName", guardianLabel: "guardianLabel", guardianNid: "nidRequired", guardianOccupation: "occupationRequired" });
    const uncle = parseApplicationForm(form({ ...good, guardianRelation: "OTHER", guardianName: "রফিক উদ্দিন", guardianLabel: "চাচা", guardianNid: "১২৩৪৫৬৭৮৯০১২৩", guardianOccupation: "প্রবাসী", fatherPhone: "01811000000" }), NOW);
    expect(uncle.ok && uncle.data).toMatchObject({ guardianName: "রফিক উদ্দিন", guardianLabel: "চাচা", guardianNid: "1234567890123", guardianOccupation: "প্রবাসী", fatherPhone: "01811000000" });
    // the father as guardian: someone else's boxes are dropped
    const typed = parseApplicationForm(form({ ...good, guardianNid: "1234567890", guardianOccupation: "x" }), NOW);
    expect(typed.ok && typed.data).toMatchObject({ guardianNid: null, guardianOccupation: null });
  });
  it("a living parent's English name, NID and work are asked; a parent who died gives only the names", () => {
    const empty = parseApplicationForm(form({ ...good, fatherNameEn: "", fatherNid: "", fatherOccupation: "", motherNid: " " }), NOW);
    expect(!empty.ok && empty.errors).toEqual({ fatherNameEn: "nameEn", fatherNid: "nidRequired", fatherOccupation: "occupationRequired", motherNid: "nidRequired" });
    const gone = parseApplicationForm(form({ ...good, motherDead: "on", motherNid: "", motherOccupation: "" }), NOW);
    expect(gone.ok).toBe(true);
    expect(!parseApplicationForm(form({ ...good, motherDead: "on", motherNameEn: "" }), NOW).ok).toBe(true);
  });
  it("the address: areas inside each other, the permanent one unless the same", () => {
    const ok = parseApplicationForm(form(good), NOW);
    expect(ok.ok && ok.data).toMatchObject({ present: { division: 8, district: 63, upazila: 475, union: 4400, village: "চরপাড়া", postOffice: "Jamalpur", postCode: "2000" }, permanent: null });
    // Dhaka division with Jamalpur district; a 3-digit post code
    const wrong = parseApplicationForm(form({ ...good, "present.division": "6", "present.postCode": "200" }), NOW);
    expect(!wrong.ok && wrong.errors).toEqual({ "present.district": "district", "present.postCode": "postCode" });
    const apart = parseApplicationForm(form({ ...good, sameAddress: "", "permanent.division": "8", "permanent.district": "63", "permanent.upazila": "9063", "permanent.union": "0", "permanent.village": "Holding 4, Station Road", "permanent.postOffice": "Jamalpur" }), NOW);
    expect(apart.ok && apart.data.permanent).toEqual({ division: 8, district: 63, upazila: 9063, union: 0, village: "Holding 4, Station Road", postOffice: "Jamalpur", postCode: null });
  });
  it("the photo: a JPEG the browser made", () => {
    const bad = parseApplicationForm(form({ ...good, photo: "data:image/png;base64,AAAA" }), NOW);
    expect(!bad.ok && bad.errors).toEqual({ photo: "photo" });
  });
  it("the hidden field gives a bot away", () => {
    expect(isBot(form({ website: "http://spam" }))).toBe(true);
    expect(isBot(form({}))).toBe(false);
  });
});

describe("each class's form", () => {
  it("what a class asks, from its level", () => {
    expect(formNeeds({ level: "PRE_PRIMARY", order: 2, hasGroups: false })).toEqual({ prevSchool: false, group: false, ssc: false });
    expect(formNeeds({ level: "PRIMARY", order: 4, hasGroups: false })).toEqual({ prevSchool: false, group: false, ssc: false }); // class One
    expect(formNeeds({ level: "PRIMARY", order: 6, hasGroups: false })).toEqual({ prevSchool: true, group: false, ssc: false });
    expect(formNeeds({ level: "SECONDARY", order: 12, hasGroups: true })).toEqual({ prevSchool: true, group: true, ssc: false });
    expect(formNeeds({ level: "HIGHER_SECONDARY", order: 14, hasGroups: true })).toEqual({ prevSchool: true, group: true, ssc: true });
  });
  it("completed years on a day", () => {
    expect(ageOn("2020-05-14", "2027-01-01")).toBe(6);
    expect(ageOn("2020-01-01", "2027-01-01")).toBe(7);
    expect(ageOn("2020-01-02", "2027-01-01")).toBe(6);
  });

  const input = { dateOfBirth: "2010-03-01", prevSchool: "আলো স্কুল", prevClass: "দশম" } as Parameters<typeof classRules>[1];
  const none: RawExtras = { groupId: "", sscRoll: "", sscRegNo: "", sscBoard: "", sscYear: "", sscGpa: "", electiveSubjectIds: "", optionalSubjectId: "" };
  const eleven = { needs: { prevSchool: true, group: true, ssc: true }, minAge: null, maxAge: null, day: "2027-01-01", groupIds: [3, 4], thisYear: 2026 };
  it("class 11: group of the school and a sane SSC result, Bangla digits fine", () => {
    expect(classRules({ ...none, groupId: "3", sscRoll: "১২৩৪৫৬", sscRegNo: "2015123456", sscBoard: "DHAKA", sscYear: "২০২৬", sscGpa: "4.5" }, input, eleven)).toEqual({
      ok: true, extras: { groupId: 3, sscRoll: "123456", sscRegNo: "2015123456", sscBoard: "DHAKA", sscYear: 2026, sscGpa: "4.50", electiveSubjectIds: null, optionalSubjectId: null },
    });
    expect(classRules({ ...none, groupId: "9", sscRoll: "12", sscRegNo: "x", sscBoard: "", sscYear: "2022", sscGpa: "0.5" }, input, eleven)).toEqual({
      ok: false, errors: { groupId: "groupId", sscRoll: "sscRoll", sscRegNo: "sscRegNo", sscBoard: "sscBoard", sscYear: "sscYear", sscGpa: "sscGpa" },
    });
  });
  it("a class that doesn't ask keeps nothing extra; age limits checked", () => {
    const play = { needs: { prevSchool: false, group: false, ssc: false }, minAge: 3, maxAge: 4, day: "2027-01-01", groupIds: [], thisYear: 2026 };
    expect(classRules({ ...none, sscRoll: "123456" }, { ...input, dateOfBirth: "2023-01-01" }, play)).toEqual({ ok: true, extras: { groupId: null, sscRoll: null, sscRegNo: null, sscBoard: null, sscYear: null, sscGpa: null, electiveSubjectIds: null, optionalSubjectId: null } });
    expect(classRules(none, { ...input, dateOfBirth: "2024-01-02" }, play)).toEqual({ ok: false, errors: { dateOfBirth: "ageLimit" } });
    expect(classRules(none, { ...input, prevSchool: null, prevClass: null }, { ...play, minAge: null, maxAge: null, needs: { prevSchool: true, group: false, ssc: false } })).toEqual({ ok: false, errors: { prevSchool: "required", prevClass: "required" } });
  });
  it("T10.9 class 9 Science: the subjects by the group's rule; required where offered; nothing for a group without", () => {
    // Higher Math 126, Biology 138, Agriculture 134 (4th only, Biology stays)
    const science = { offered: [{ id: 126, fourthOnly: false }, { id: 138, fourthOnly: false }, { id: 134, fourthOnly: true, needs: 138 }], rule: { pick: 2, fourthRequired: true } };
    const nine = { needs: { prevSchool: false, group: true, ssc: false }, minAge: null, maxAge: null, day: "2027-01-01", groupIds: [3, 4], thisYear: 2026, subjectsFor: (g: number | null) => (g === 3 ? science : null) };
    const pick = (electiveSubjectIds: string, optionalSubjectId: string, groupId = "3") => classRules({ ...none, groupId, electiveSubjectIds, optionalSubjectId }, input, nine);
    expect(pick("138,134", "134")).toMatchObject({ ok: true, extras: { groupId: 3, electiveSubjectIds: [138, 134], optionalSubjectId: 134 } });
    expect(pick("", "")).toEqual({ ok: false, errors: { electiveSubjectIds: "subjectsRequired" } });
    expect(pick("126,134", "134")).toEqual({ ok: false, errors: { electiveSubjectIds: "fourthNeeds" } });
    expect(pick("126,138,134", "134")).toEqual({ ok: false, errors: { electiveSubjectIds: "electiveCount" } });
    expect(pick("126,999", "126")).toEqual({ ok: false, errors: { electiveSubjectIds: "subjectOffered" } });
    expect(pick("126,138", "")).toEqual({ ok: false, errors: { optionalSubjectId: "fourthRequired" } });
    expect(pick("", "", "4")).toMatchObject({ ok: true, extras: { groupId: 4, electiveSubjectIds: null } }); // Business here: nothing to choose
    expect(pick("138,134", "134", "9")).toEqual({ ok: false, errors: { groupId: "groupId" } }); // a wrong group: subjects not judged yet
  });
});

describe("the form in steps", () => {
  const eleven = { prevSchool: true, group: true, ssc: true };
  it("the SSC step only for a class that asks it", () => {
    expect(applySteps(null)).toEqual(["class", "child", "parents", "address", "review"]);
    expect(applySteps(eleven)).toEqual(["class", "child", "ssc", "parents", "address", "review"]);
  });
  it("a failed save goes back to the first step with an error", () => {
    expect(stepOf({ phone: "phone", birthRegNo: "duplicate" }, applySteps(null))).toBe("child");
    expect(stepOf({ sscGpa: "sscGpa" }, applySteps(eleven))).toBe("ssc");
    expect(stepOf({}, applySteps(null))).toBeNull();
  });
  it("Next judges only this step, by the server's rules", () => {
    const f = form({ seatId: "3", nameBn: "রাহিম", nameEn: "Rahim", dateOfBirth: "2010-03-01", birthRegNo: "20101234567890123", gender: "MALE", religion: "ISLAM", prevSchool: "", groupId: "9" });
    const rule = { needs: eleven, minAge: null, maxAge: null, day: "2027-01-01", groupIds: [1, 2] };
    const now = new Date("2026-11-07T06:00:00Z");
    expect(checkStep(f, "class", rule, now)).toEqual({});
    expect(checkStep(f, "child", rule, now)).toEqual({ photo: "photo", prevSchool: "required", prevClass: "required", groupId: "groupId" });
    expect(checkStep(f, "ssc", rule, now)).toEqual({ sscRoll: "sscRoll", sscRegNo: "sscRegNo", sscBoard: "sscBoard", sscYear: "sscYear", sscGpa: "sscGpa" });
    expect(Object.keys(checkStep(f, "parents", rule, now)).sort()).toEqual([
      "fatherName", "fatherNameEn", "fatherNid", "fatherOccupation", "guardianRelation", "motherName", "motherNameEn", "motherNid", "motherOccupation", "phone",
    ]); // every empty box at once, the NID and work too
    expect(Object.keys(checkStep(f, "address", rule, now)).sort()).toEqual([
      "permanent.district", "permanent.division", "permanent.postOffice", "permanent.union", "permanent.upazila", "permanent.village",
      "present.district", "present.division", "present.postOffice", "present.union", "present.upazila", "present.village",
    ]);
    expect(checkStep(form({}), "class", null, now)).toEqual({ seatId: "seatId" });
  });
});

describe("the admission test's date and place", () => {
  it("Dhaka time from the datetime box; place required; rules one a line", async () => {
    const { ExamScheduleInput, dhakaLocalInput } = await import("./admission-schema");
    const ok = ExamScheduleInput.safeParse({ examAt: "2026-12-05T10:00", examPlace: "  মূল   ভবন ", examNote: " কলম আনবে \n\n পেন্সিল " });
    expect(ok.success && ok.data).toEqual({ examAt: new Date("2026-12-05T04:00:00Z"), examPlace: "মূল ভবন", examNote: "কলম আনবে\nপেন্সিল" });
    expect(dhakaLocalInput(new Date("2026-12-05T04:00:00Z"))).toBe("2026-12-05T10:00");
    const bad = ExamScheduleInput.safeParse({ examAt: "2026-02-30T10:00", examPlace: "x", examNote: "" });
    expect(bad.success ? [] : bad.error.issues.map((i) => i.message)).toEqual(["examAt", "examPlace"]);
  });
});

