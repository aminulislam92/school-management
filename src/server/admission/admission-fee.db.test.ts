// npm run test:db — the chosen's admission fee online (T10.3): the class's one-time fees, paid
// through the gateway (faked here), "admission confirmed" (never taken off for lateness), and the
// student's invoices and receipt made when the office admits the child.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseApplicationForm, type RawExtras, type SeatInput } from "./admission-schema";
import { admissionFeeState, setAdmitFeeOnline, settleAdmissionFee, startAdmissionFeePayment } from "./admission-fee";
import { APPLICATION_FILLER } from "./application-fixture";
import { submitApplication } from "./applications";
import { getCircular, saveCircular, setCircularPublished } from "./circulars";
import { parsePaySettings } from "./pay-schema";
import { acceptApplication, finishGatewayPayment, savePaySettings } from "./payments";
import { admitSelected, lapseAndCall, publishResult, runSelection, setSeatAdmitBy } from "./selection";
import type { Fetcher } from "./sslcommerz";

const settings = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ feeCashEnabled: "on", ...o })) f.set(k, v);
  const r = parsePaySettings(f, { sslPass: false, bkashSecret: false, bkashPassword: false });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.data;
};
const fake = (answer: Record<string, unknown>): Fetcher => async (url, init) => {
  if (url.includes("/gwprocess/")) {
    expect(new URLSearchParams(String(init?.body)).get("total_amount")).toBe("3500.00"); // admission + session, not the monthly fee
    return new Response(JSON.stringify({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/EasyCheckOut/adm" }));
  }
  return new Response(JSON.stringify(answer));
};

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
  planId = (await db.plan.create({ data: { name: `AF ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `af-${run}@x.test` } })).id;
  S = await makeSchool(`af-${run}`);
  other = await makeSchool(`af2-${run}`);
  const sessionId = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S } })).id;
  const classes = (await db.schoolClass.findMany({ where: { schoolId: S, isActive: true }, orderBy: { order: "asc" }, select: { id: true } })).map((c) => c.id);
  const seat = (classId: number, seats: number, selection: "LOTTERY" | "EXAM"): SeatInput => ({ classId, seats, fee: "0.00", selection, isOpen: true, applyFrom: null, applyTo: null, minAge: null, maxAge: null });
  const r = await saveCircular(forSchool(S), S, null, { sessionId, title: "ভর্তি ২০২৭", notes: null, applyFrom: "2026-11-10", applyTo: "2026-11-30", ageOn: null, seats: [seat(classes[0], 2, "LOTTERY"), seat(classes[1], 1, "EXAM")] }, actor);
  cid = r.ok ? r.id : 0;
  await setCircularPublished(forSchool(S), S, cid, true, actor, new Date("2026-11-05"));
  [lotterySeat] = (await getCircular(forSchool(S), cid))!.seats.map((s) => s.id);
  sectionId = (await db.section.create({ data: { schoolId: S, classId: classes[0], name: "ক", capacity: 40 } })).id;
  // the class's one-time fees in the fee setup (and a monthly one that is not asked at admission)
  const type = (nameEn: string) => db.feeType.findFirstOrThrow({ where: { schoolId: S, nameEn }, select: { id: true } });
  for (const [nameEn, amount] of [["Admission Fee", "2000"], ["Session Fee", "1500"], ["Monthly Tuition", "500"]] as const) {
    await db.feeStructure.create({ data: { schoolId: S, sessionId, classId: classes[0], feeTypeId: (await type(nameEn)).id, amount } });
  }
  await savePaySettings(forSchool(S), S, settings({ sslEnabled: "on", sslStoreId: "testbox", sslStorePass: "qwerty", sslSandbox: "on" }), actor);
  for (const k of ["a", "b", "c", "d", "e"]) await apply(k, lotterySeat, `Lottery ${k.toUpperCase()}`);
}, 90_000);

afterAll(async () => {
  for (const id of [S, other]) {
    const where = { schoolId: id };
    await db.admissionPayment.deleteMany({ where });
    await db.admissionPaySetting.deleteMany({ where });
    await db.paymentAllocation.deleteMany({ where: { payment: where } });
    await db.payment.deleteMany({ where });
    await db.invoiceLine.deleteMany({ where: { invoice: where } });
    await db.invoice.deleteMany({ where });
    await db.feeStructure.deleteMany({ where });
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

const chosen = () => db.admissionApplication.findMany({ where: { seatId: lotterySeat, status: "SELECTED" }, orderBy: { meritPos: "asc" }, select: { id: true, token: true, confirmedAt: true } });

describe("the admission fee online (T10.3)", () => {
  it("off until the office switches it on, after publishing", async () => {
    await runSelection(sdb(), S, lotterySeat, 2, actor, AFTER);
    expect(await setAdmitFeeOnline(sdb(), S, lotterySeat, true, actor)).toEqual({ ok: false, error: "notPublished" });
    await publishResult(sdb(), S, lotterySeat, "", actor, AFTER);
    const [first] = await chosen();
    expect((await admissionFeeState(sdb(), first.id, "2026-12-03"))!).toMatchObject({ on: false, canPay: false });
    expect(await startAdmissionFeePayment(sdb(), S, first.token, "http://x", { email: "x@y.z" }, "SSLCOMMERZ", AFTER, fake({}))).toEqual({ ok: false, error: "notOwed" });
    expect(await setAdmitFeeOnline(sdb(), S, lotterySeat, true, actor)).toEqual({ ok: true });
    expect(await setAdmitFeeOnline(forSchool(other), other, lotterySeat, true, actor)).toEqual({ ok: false, error: "notFound" });
  });

  it("the class's one-time fees; paid through the gateway → admission confirmed", async () => {
    const [first] = await chosen();
    const st = (await admissionFeeState(sdb(), first.id, "2026-12-03"))!;
    expect([st.canPay, st.fee.total, st.fee.lines.map((l) => [l.nameEn, l.amount])]).toEqual([true, "3500.00", [["Admission Fee", "2000.00"], ["Session Fee", "1500.00"]]]);
    expect(await startAdmissionFeePayment(sdb(), S, first.token, "http://x", { email: "x@y.z" }, "SSLCOMMERZ", AFTER, fake({}))).toEqual({ ok: true, url: "https://sandbox.sslcommerz.com/EasyCheckOut/adm" });
    const pay = await db.admissionPayment.findFirstOrThrow({ where: { applicationId: first.id, purpose: "ADMISSION" } });
    expect([pay.status, pay.amount.toFixed(2)]).toEqual(["PENDING", "3500.00"]);
    expect(await finishGatewayPayment(sdb(), S, pay.tranId!, "VALA", fake({ status: "VALID", tran_id: pay.tranId, amount: "3500.00", bank_tran_id: "BANKA" }))).toEqual({ token: first.token, paid: true });
    const after = await db.admissionApplication.findUniqueOrThrow({ where: { id: first.id }, select: { status: true, confirmedAt: true } });
    expect(after.status).toBe("SELECTED"); // not a student yet: the office sees the papers first
    expect(after.confirmedAt).not.toBeNull();
    const again = (await admissionFeeState(sdb(), first.id, "2026-12-03"))!;
    expect([again.canPay, again.paid?.amount]).toEqual([false, "3500.00"]);
  });

  it("confirmed is never taken off for lateness", async () => {
    await setSeatAdmitBy(sdb(), S, lotterySeat, "2026-12-10", actor);
    const r = await lapseAndCall(sdb(), S, lotterySeat, "সময়মতো ভর্তি হয়নি", "2026-12-20", actor, "2026-12-11");
    expect(r.ok && r.lapsed).toBe(1); // only the one who didn't pay
    const left = await chosen();
    expect(left.filter((x) => x.confirmedAt).length).toBe(1);
  });

  it("admitted by the office: the fees become the student's invoices and the payment their receipt, once", async () => {
    const confirmed = (await chosen()).find((x) => x.confirmedAt)!;
    const r = await admitSelected(sdb(), S, lotterySeat, sectionId, actor);
    const mine = r.ok && r.outcomes!.find((o) => o.applicationId === confirmed.id);
    expect(mine && mine.ok && typeof mine.receiptId).toBe("number");
    const receipt = await db.payment.findUniqueOrThrow({ where: { id: (mine as { receiptId: number }).receiptId }, select: { amount: true, method: true, trxId: true, enrollmentId: true, allocations: { select: { amount: true } } } });
    expect([receipt.amount.toFixed(2), receipt.method, receipt.trxId, receipt.allocations.length]).toEqual(["3500.00", "SSLCOMMERZ", "BANKA", 2]);
    const invoices = await db.invoice.findMany({ where: { enrollmentId: receipt.enrollmentId }, orderBy: { feeTypeId: "asc" }, select: { status: true, totalAmount: true } });
    expect(invoices.map((i) => [i.status, i.totalAmount.toFixed(2)])).toEqual([["PAID", "2000.00"], ["PAID", "1500.00"]]);
    expect(await settleAdmissionFee(sdb(), S, confirmed.id, actor)).toEqual({ ok: true, paymentId: null });
    expect((await db.admissionPayment.findFirstOrThrow({ where: { applicationId: confirmed.id, purpose: "ADMISSION" } })).receiptId).toBe(receipt ? (mine as { receiptId: number }).receiptId : -1);
    expect(await admissionFeeState(forSchool(other), confirmed.id, "2026-12-03")).toBeNull();
  });
});
