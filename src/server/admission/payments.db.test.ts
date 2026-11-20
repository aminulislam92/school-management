// npm run test:db — the application fee and the office's decision (T6.10): cash, free seats,
// an old Send Money TrxID still waiting, rejecting and reopening, and the two online gateways —
// SSLCommerz and bKash (their APIs faked here).
import { randomBytes } from "node:crypto";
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
import { parsePaySettings } from "./pay-schema";
import {
  acceptApplication, applicationPayments, closeGatewayPayment, feeState, feeWord, finishBkashPayment, finishGatewayPayment, gatewaysReady, paySettings, recordCash,
  rejectApplication, rejectPayment, reopenApplication, savePaySettings, startGatewayPayment, verifyPayment,
} from "./payments";
import { forgetBkashTokens } from "./bkash";
import type { Fetcher } from "./sslcommerz";

process.env.SECRET_BOX_KEY ||= randomBytes(32).toString("base64");
const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
let paidSeat: number;
let freeSeat: number;
let cid: number;
const sdb = () => forSchool(S);
const NOW = new Date("2026-11-15T06:00:00Z");

async function makeSchool(code: string) {
  const r = await createSchool(
    NewSchoolInput.parse({
      code, nameBn: "ফি স্কুল", nameEn: "Fee School", eiin: "", board: "", levels: ["PRIMARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@school.test`, adminPhone: "",
    }),
    actor, new Date("2026-11-01T00:00:00Z"),
  );
  if (!r.ok) throw new Error("setup");
  return r.schoolId;
}

const NO: RawExtras = { groupId: "", sscRoll: "", sscRegNo: "", sscBoard: "", sscYear: "", sscGpa: "" };
let n = 0;
async function apply(seatId: number) {
  n++;
  const f = new FormData();
  const v = {
    seatId: String(seatId), nameBn: "রাহিম", nameEn: "Rahim", dateOfBirth: "2020-03-01", gender: "MALE", religion: "ISLAM", birthRegNo: `2020${String(n).padStart(13, "0")}`,
    prevSchool: "আলো স্কুল", prevClass: "প্রথম", fatherName: "করিম", motherName: "সালমা", guardianRelation: "FATHER", phone: `0171${String(n).padStart(7, "0")}`, ...APPLICATION_FILLER,
  };
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  const p = parseApplicationForm(f, NOW);
  if (!p.ok) throw new Error(JSON.stringify(p.errors));
  const r = await submitApplication(sdb(), S, cid, p.data, NO, null, NOW);
  if (!r.ok) throw new Error(r.error);
  const a = await db.admissionApplication.findUniqueOrThrow({ where: { token: r.token }, select: { id: true } });
  return { token: r.token, id: a.id };
}
const settings = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ feeCashEnabled: "on", ...o })) f.set(k, v); // fees in the portal: cash, as by default
  const r = parsePaySettings(f, { sslPass: false, bkashSecret: false, bkashPassword: false });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.data;
};
const app = (id: number) => db.admissionApplication.findUniqueOrThrow({ where: { id }, select: { status: true, decisionNote: true } });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `FEE ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `fee-${run}@x.test` } })).id;
  S = await makeSchool(`fee-${run}`);
  other = await makeSchool(`fee2-${run}`);
  const sessionId = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S } })).id;
  const classes = (await db.schoolClass.findMany({ where: { schoolId: S, isActive: true }, orderBy: { order: "asc" }, select: { id: true } })).map((c) => c.id);
  const seat = (classId: number, fee: string): SeatInput => ({ classId, seats: 40, fee, selection: "LOTTERY", isOpen: true, applyFrom: null, applyTo: null, minAge: null, maxAge: null });
  const r = await saveCircular(forSchool(S), S, null, { sessionId, title: "ভর্তি", notes: null, applyFrom: "2026-11-10", applyTo: "2026-11-30", ageOn: null, seats: [seat(classes[0], "500.00"), seat(classes[1], "0.00")] }, actor);
  cid = r.ok ? r.id : 0;
  await setCircularPublished(forSchool(S), S, cid, true, actor, new Date("2026-11-05"));
  [paidSeat, freeSeat] = (await getCircular(forSchool(S), cid))!.seats.map((s) => s.id);
  await savePaySettings(forSchool(S), S, settings({
    sslEnabled: "on", sslStoreId: "testbox", sslStorePass: "qwerty", sslSandbox: "on",
    bkashEnabled: "on", bkashAppKey: "appkey123", bkashAppSecret: "bk-secret", bkashUsername: "01770618567", bkashPassword: "bk-pass", bkashSandbox: "on",
  }), actor);
}, 60_000);

afterAll(async () => {
  for (const id of [S, other]) {
    const where = { schoolId: id };
    await db.smsCreditTransaction.deleteMany({ where });
    await db.smsMessage.deleteMany({ where });
    await db.admissionPayment.deleteMany({ where });
    await db.admissionPaySetting.deleteMany({ where });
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
    await db.group.deleteMany({ where });
    await db.schoolClass.deleteMany({ where });
    await db.schoolSetting.deleteMany({ where });
    await db.school.delete({ where: { id } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("settings", () => {
  it("the secrets are sealed and never read back or logged", async () => {
    const s = await paySettings(sdb());
    expect(s).toMatchObject({ sslStoreId: "testbox", hasPass: true, bkashAppKey: "appkey123", hasBkashSecret: true, hasBkashPassword: true });
    for (const k of ["sslStorePass", "bkashAppSecret", "bkashPassword"]) expect(s).not.toHaveProperty(k);
    expect(gatewaysReady(s)).toEqual(["SSLCOMMERZ", "BKASH_PGW"]);
    const raw = await db.admissionPaySetting.findFirstOrThrow({ where: { schoolId: S } });
    expect([raw.sslStorePass, raw.bkashAppSecret, raw.bkashPassword].every((x) => x?.startsWith("v1:"))).toBe(true);
    const log = JSON.stringify((await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "AdmissionPaySetting" } })).after);
    for (const secret of ["qwerty", "bk-secret", "bk-pass"]) expect(log).not.toContain(secret);
  });
});

/** A Send Money TrxID from before it was taken away (rows like this may still be waiting). */
const oldTrx = (applicationId: number, trxId: string) =>
  db.admissionPayment.create({ data: { schoolId: S, applicationId, method: "BKASH", amount: "500", trxId, senderPhone: "01911000000" } });

describe("cash, and an old TrxID still waiting", () => {
  it("cash at the office accepts it", async () => {
    const a = await apply(paidSeat);
    expect(feeWord((await applicationPayments(sdb(), a.token))!)).toBe("due");
    expect((await recordCash(sdb(), S, a.id, "রসিদ ৫৫", actor)).ok).toBe(true);
    expect((await app(a.id)).status).toBe("PAID");
    expect(feeState((await applicationPayments(sdb(), a.token))!).verified?.method).toBe("CASH");
    expect(await recordCash(sdb(), S, a.id, null, actor)).toEqual({ ok: false, error: "notOwed" });
  });

  it("an old TrxID: waiting (no online payment meanwhile); the office verifies or refuses it", async () => {
    const a = await apply(paidSeat);
    const p = await oldTrx(a.id, `OLD${run}`.toUpperCase());
    expect(feeWord((await applicationPayments(sdb(), a.token))!)).toBe("waiting");
    expect(await startGatewayPayment(sdb(), S, a.token, "http://x", { email: "x@y.z" })).toEqual({ ok: false, error: "waiting" });
    expect(await verifyPayment(forSchool(other), other, p.id, actor)).toEqual({ ok: false, error: "notFound" });
    expect((await verifyPayment(sdb(), S, p.id, actor, NOW)).ok).toBe(true);
    expect((await app(a.id)).status).toBe("PAID");
    expect(await verifyPayment(sdb(), S, p.id, actor, NOW)).toEqual({ ok: false, error: "notPending" });

    const b = await apply(paidSeat);
    const q = await oldTrx(b.id, `OLD2${run}`.toUpperCase());
    expect(await rejectPayment(sdb(), S, q.id, "এই TrxID-তে টাকা আসেনি", actor)).toEqual({ ok: true, decided: null });
    expect(feeWord((await applicationPayments(sdb(), b.token))!)).toBe("due"); // may pay again now
  });
});

describe("decisions", () => {
  it("a free seat is accepted by the office; a paid one not before its fee", async () => {
    const free = await apply(freeSeat);
    const paid = await apply(paidSeat);
    expect(await acceptApplication(sdb(), S, paid.id, actor)).toEqual({ ok: false, error: "unpaid" });
    expect((await acceptApplication(sdb(), S, free.id, actor)).ok).toBe(true);
    expect((await app(free.id)).status).toBe("PAID");
    expect(await startGatewayPayment(sdb(), S, free.token, "http://x", { email: "x@y.z" }, "BKASH_PGW")).toEqual({ ok: false, error: "notOwed" });
  });

  it("rejected with a reason (a waiting TrxID goes with it); opened again → back where it was", async () => {
    const a = await apply(paidSeat);
    await oldTrx(a.id, `REJ${run}`.toUpperCase());
    expect((await rejectApplication(sdb(), S, a.id, "বয়স মেলে না", actor)).ok).toBe(true);
    expect(await app(a.id)).toEqual({ status: "REJECTED", decisionNote: "বয়স মেলে না" });
    expect((await applicationPayments(sdb(), a.token))!.payments[0].status).toBe("REJECTED");
    expect(await rejectApplication(sdb(), S, a.id, "আবার", actor)).toEqual({ ok: false, error: "decided" });
    expect((await reopenApplication(sdb(), S, a.id, actor)).ok).toBe(true);
    expect(await app(a.id)).toEqual({ status: "SUBMITTED", decisionNote: null });

    const b = await apply(paidSeat);
    await recordCash(sdb(), S, b.id, null, actor);
    await rejectApplication(sdb(), S, b.id, "ভুল তথ্য", actor);
    await reopenApplication(sdb(), S, b.id, actor);
    expect((await app(b.id)).status).toBe("PAID"); // its fee is in
  });
});

describe("the online gateway", () => {
  const calls: string[] = [];
  const fake = (answer: Record<string, unknown>, session: Record<string, unknown> = { status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/EasyCheckOut/abc" }): Fetcher =>
    async (url, init) => {
      calls.push(url);
      if (url.includes("/gwprocess/")) {
        const body = new URLSearchParams(String(init?.body));
        expect(body.get("store_passwd")).toBe("qwerty"); // the sealed password, opened only to send
        expect(body.get("total_amount")).toBe("500.00");
        return new Response(JSON.stringify(session));
      }
      return new Response(JSON.stringify(answer));
    };

  it("start → the gateway's page; only the validation API's VALID for our amount accepts", async () => {
    const a = await apply(paidSeat);
    const start = await startGatewayPayment(sdb(), S, a.token, "http://fee.localhost:3000", { email: "x@y.z" }, "SSLCOMMERZ", fake({}));
    expect(start).toEqual({ ok: true, url: "https://sandbox.sslcommerz.com/EasyCheckOut/abc" });
    const pay = await db.admissionPayment.findFirstOrThrow({ where: { applicationId: a.id, method: "SSLCOMMERZ" } });
    expect(pay.status).toBe("PENDING");
    // a forged "success" without a val_id does nothing
    expect(await finishGatewayPayment(sdb(), S, pay.tranId!, null)).toEqual({ token: a.token, paid: false });
    // short amount → failed
    expect(await finishGatewayPayment(sdb(), S, pay.tranId!, "VAL1", fake({ status: "VALID", tran_id: pay.tranId, amount: "50" }))).toEqual({ token: a.token, paid: false });
    expect((await db.admissionPayment.findUniqueOrThrow({ where: { id: pay.id } })).status).toBe("FAILED");
    // the real answer (IPN after the failed browser return) → verified, accepted, once
    const ok = fake({ status: "VALID", tran_id: pay.tranId, amount: "500.00", bank_tran_id: "BANK77" });
    expect(await finishGatewayPayment(sdb(), S, pay.tranId!, "VAL2", ok)).toEqual({ token: a.token, paid: true });
    expect(await finishGatewayPayment(sdb(), S, pay.tranId!, "VAL2", ok)).toEqual({ token: a.token, paid: true });
    expect((await app(a.id)).status).toBe("PAID");
    expect(await db.admissionPayment.findUniqueOrThrow({ where: { id: pay.id } })).toMatchObject({ status: "VERIFIED", trxId: "BANK77", valId: "VAL2" });
    // another school's site can't touch it
    expect(await finishGatewayPayment(forSchool(other), other, pay.tranId!, "VAL2", ok)).toBeNull();
  });

  it("cancel closes the try; a gateway that says no is a refusal", async () => {
    const a = await apply(paidSeat);
    await startGatewayPayment(sdb(), S, a.token, "http://x", { email: "x@y.z" }, "SSLCOMMERZ", fake({}));
    const pay = await db.admissionPayment.findFirstOrThrow({ where: { applicationId: a.id, method: "SSLCOMMERZ" } });
    expect(await closeGatewayPayment(sdb(), pay.tranId!, "cancelled")).toBe(a.token);
    expect((await db.admissionPayment.findUniqueOrThrow({ where: { id: pay.id } })).status).toBe("FAILED");
    expect(await startGatewayPayment(sdb(), S, a.token, "http://x", { email: "x@y.z" }, "SSLCOMMERZ", fake({}, { status: "FAILED", failedreason: "Store Credential Error" }))).toEqual({ ok: false, error: "gateway" });
    const free = await apply(freeSeat);
    expect(await startGatewayPayment(sdb(), S, free.token, "http://x", { email: "x@y.z" }, "SSLCOMMERZ", fake({}))).toEqual({ ok: false, error: "notOwed" });
  });
});

describe("bKash (Tokenized Checkout)", () => {
  /** bKash's API, faked: each path answers what `answers` says; the requests are kept. */
  const bkash = (answers: Partial<Record<"grant" | "create" | "execute" | "status", Record<string, unknown> | null>>) => {
    const seen: { path: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
    const fetcher: Fetcher = async (url, init) => {
      const path = url.replace(/^.*\/checkout\//, "");
      seen.push({ path, headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body ?? "{}")) });
      const key = path === "token/grant" ? "grant" : path === "payment/status" ? "status" : (path as "create" | "execute");
      const a = answers[key];
      if (a === null) throw new Error("timeout");
      return new Response(JSON.stringify(a ?? {}));
    };
    return { fetcher, seen };
  };
  const GRANT = { id_token: "tok-1", expires_in: 3600, statusCode: "0000" };
  const done = (tranId: string, amount = "500.00") => ({ statusCode: "0000", transactionStatus: "Completed", trxID: "BKTRX77", amount, currency: "BDT", merchantInvoiceNumber: tranId });

  it("create → bKash's page; the callback's 'success' alone proves nothing — execute must say Completed for our amount", async () => {
    forgetBkashTokens();
    const a = await apply(paidSeat);
    const create = bkash({ grant: GRANT, create: { statusCode: "0000", paymentID: "PAY-A", bkashURL: "https://sandbox.payment.bkash.com/?paymentId=PAY-A" } });
    const start = await startGatewayPayment(sdb(), S, a.token, "http://fee.localhost:3000", { email: "x@y.z" }, "BKASH_PGW", create.fetcher);
    expect(start).toEqual({ ok: true, url: "https://sandbox.payment.bkash.com/?paymentId=PAY-A" });
    // the secrets were opened only to send them
    expect(create.seen[0].headers).toMatchObject({ username: "01770618567", password: "bk-pass" });
    expect(create.seen[0].body).toEqual({ app_key: "appkey123", app_secret: "bk-secret" });
    const pay = await db.admissionPayment.findFirstOrThrow({ where: { applicationId: a.id, method: "BKASH_PGW" } });
    expect(create.seen[1].body).toMatchObject({ amount: "500.00", currency: "BDT", intent: "sale", merchantInvoiceNumber: pay.tranId, callbackURL: "http://fee.localhost:3000/api/admission/bkash/callback" });
    expect([pay.status, pay.valId]).toEqual(["PENDING", "PAY-A"]);

    // "success" but bKash says the amount was 50 → not paid
    expect(await finishBkashPayment(sdb(), S, "PAY-A", "success", bkash({ execute: done(pay.tranId!, "50"), status: done(pay.tranId!, "50") }).fetcher)).toEqual({ token: a.token, paid: false });
    expect((await db.admissionPayment.findUniqueOrThrow({ where: { id: pay.id } })).status).toBe("FAILED");
    // another school's site can't touch it
    expect(await finishBkashPayment(forSchool(other), other, "PAY-A", "success", bkash({ execute: done(pay.tranId!) }).fetcher)).toBeNull();
    // execute timed out; the status says Completed → verified, accepted, once
    const late = bkash({ execute: null, status: done(pay.tranId!) });
    expect(await finishBkashPayment(sdb(), S, "PAY-A", "success", late.fetcher)).toEqual({ token: a.token, paid: true });
    expect(late.seen.map((x) => x.path)).toEqual(["execute", "payment/status"]); // the token was kept from before
    expect(await finishBkashPayment(sdb(), S, "PAY-A", "success", late.fetcher)).toEqual({ token: a.token, paid: true });
    expect(await db.admissionPayment.findUniqueOrThrow({ where: { id: pay.id } })).toMatchObject({ status: "VERIFIED", trxId: "BKTRX77" });
    expect((await app(a.id)).status).toBe("PAID");
  });

  it("cancel or failure closes the try (bKash isn't even asked); a refused create is a gateway refusal", async () => {
    const a = await apply(paidSeat);
    await startGatewayPayment(sdb(), S, a.token, "http://x", { email: "x@y.z" }, "BKASH_PGW", bkash({ grant: GRANT, create: { statusCode: "0000", paymentID: "PAY-B", bkashURL: "https://sandbox.payment.bkash.com/?paymentId=PAY-B" } }).fetcher);
    const asked = bkash({ execute: done("whatever") });
    expect(await finishBkashPayment(sdb(), S, "PAY-B", "cancel", asked.fetcher)).toEqual({ token: a.token, paid: false });
    expect(asked.seen).toEqual([]);
    expect((await db.admissionPayment.findFirstOrThrow({ where: { valId: "PAY-B" } })).note).toBe("cancelled");
    expect(await startGatewayPayment(sdb(), S, a.token, "http://x", { email: "x@y.z" }, "BKASH_PGW", bkash({ create: { statusCode: "2001", statusMessage: "Invalid App Key" } }).fetcher)).toEqual({ ok: false, error: "gateway" });
    expect(await finishBkashPayment(sdb(), S, "NO-SUCH", "success")).toBeNull();
  });
});
