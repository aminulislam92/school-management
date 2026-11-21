// npm run test:db — guardians paying fees online (the portal): SSLCommerz (its API faked here),
// bKash and the Sonali Payment Gateway (the pretend ones of development), the receipt made only on
// the gateway's own word.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { parsePaySettings } from "@/server/admission/pay-schema";
import { savePaySettings } from "@/server/admission/payments";
import { answerDemoPayment } from "@/server/admission/bkash-demo";
import { forgetBkashTokens } from "@/server/admission/bkash";
import { forgetSpgTokens } from "@/server/admission/spg";
import { answerDemoSpg } from "@/server/admission/spg-demo";
import type { Fetcher } from "@/server/admission/sslcommerz";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { closeFeeTry, feePayOptions, finishFeeBkash, finishFeeSpg, finishFeeSsl, listFeeOnlinePayments, startFeePayment } from "./online";
import { collectPayment } from "./payments";

process.env.SECRET_BOX_KEY ||= randomBytes(32).toString("base64");
const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const ORIGIN = "http://pay.localhost:3000";
const guardian = () => ({ id: id.guardian, phone: "01711000077", email: "g@x.test", name: "Karim" });
const owed = async () => (await db.invoice.findMany({ where: { enrollmentId: id.e1 }, orderBy: { periodMonth: "asc" } })).map((i) => `${i.periodMonth}:${i.paidAmount.toFixed(2)}:${i.status}`);

async function invoice(month: number, fee: string, late?: string) {
  const total = (Number(fee) + Number(late ?? 0)).toFixed(2);
  return (await db.invoice.create({
    data: {
      schoolId: S, enrollmentId: id.e1, sessionId: id.session, feeTypeId: id.tuition, periodYear: 2026, periodMonth: month, title: `মাসিক বেতন ${month}`,
      dueDate: new Date(`2026-${String(month).padStart(2, "0")}-10`), totalAmount: total,
      lines: { create: [{ type: "FEE", description: "fee", amount: fee }, ...(late ? [{ type: "LATE_FEE" as const, description: "late", amount: late }] : [])] },
    },
  })).id;
}

const settings = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ cashEnabled: "on", ...o })) f.set(k, v);
  const r = parsePaySettings(f, { sslPass: false, bkashSecret: false, bkashPassword: false });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.data;
};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `FOP ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `fop-${run}@x.test` } })).id;
  const r = await createSchool(NewSchoolInput.parse({
    code: `fop-${run}`, nameBn: "অনলাইন ফি", nameEn: "Online Fee", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
    planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `fop-${run}@x.test`, adminPhone: "",
  }), actor);
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  id.guardian = (await db.user.create({ data: { schoolId: S, phone: "01711000077", roles: { create: [{ role: "GUARDIAN" }] } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: six, name: "A" } })).id;
  id.tuition = (await db.feeType.findFirstOrThrow({ where: { schoolId: S, nameEn: "Monthly Tuition" } })).id;
  const st = await db.student.create({ data: { schoolId: S, studentCode: "2026-0001", nameBn: "রহিম", nameEn: "Rahim", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-03") } });
  id.e1 = (await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: id.session, classId: six, sectionId: sec, roll: 1 } })).id;
  id.jan = await invoice(1, "500.00", "50.00");
  id.feb = await invoice(2, "500.00");
  id.mar = await invoice(3, "500.00");
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.feeOnlinePayment.deleteMany({ where });
  await db.paymentAllocation.deleteMany({ where: { payment: where } });
  await db.payment.deleteMany({ where });
  await db.invoice.deleteMany({ where });
  await db.schoolCounter.deleteMany({ where });
  await db.admissionPaySetting.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.section.deleteMany({ where });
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
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("fees online from the portal", () => {
  it("off until the school switches a gateway on for fees (on for admission isn't enough)", async () => {
    await savePaySettings(sdb(), S, settings({ feeCashEnabled: "on", sslEnabled: "on", sslStoreId: "testbox", sslStorePass: "qwerty", sslSandbox: "on" }), actor);
    expect(await feePayOptions(sdb())).toEqual({ gateways: [], cash: true, instructions: null });
    expect(await startFeePayment(sdb(), S, guardian(), id.e1, "500", "SSLCOMMERZ", ORIGIN)).toEqual({ ok: false, error: "off" });
    await savePaySettings(sdb(), S, settings({ feeSslEnabled: "on", sslStoreId: "testbox", sslStorePass: "qwerty", feeBkashEnabled: "on", bkashAppKey: "demoAppKey123456", bkashAppSecret: "s", bkashUsername: "demoUser", bkashPassword: "p", bkashSandbox: "on", sslSandbox: "on", feeInstructions: "১০ তারিখের মধ্যে" }), actor);
    expect(await feePayOptions(sdb())).toEqual({ gateways: ["SSLCOMMERZ", "BKASH_PGW"], cash: false, instructions: "১০ তারিখের মধ্যে" });
  });

  it("refuses amounts: below ৳10, more than owed, nonsense", async () => {
    for (const [amount, error] of [["5", "small"], ["1551", "tooMuch"], ["abc", "amount"]] as const) {
      expect(await startFeePayment(sdb(), S, guardian(), id.e1, amount, "SSLCOMMERZ", ORIGIN)).toEqual({ ok: false, error });
    }
  });

  it("SSLCommerz: only its validation API's VALID for our tranId and amount makes the receipt (late fee first, oldest month)", async () => {
    let tranId = "";
    const fetcher: Fetcher = async (url, init) => {
      if (url.includes("/gwprocess/")) {
        const body = new URLSearchParams(String(init?.body));
        tranId = body.get("tran_id")!;
        expect([body.get("total_amount"), body.get("ipn_url")]).toEqual(["800.00", `${ORIGIN}/api/fees/sslcommerz/ipn`]);
        return new Response(JSON.stringify({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/EasyCheckOut/x" }));
      }
      return new Response(JSON.stringify({ status: "VALID", tran_id: tranId, amount: "800.00", currency_type: "BDT", currency_amount: "800.00", bank_tran_id: "BANK123" }));
    };
    const r = await startFeePayment(sdb(), S, guardian(), id.e1, "৮০০", "SSLCOMMERZ", ORIGIN, fetcher);
    expect(r).toEqual({ ok: true, url: "https://sandbox.sslcommerz.com/EasyCheckOut/x" });
    expect(tranId).toMatch(new RegExp(`^FEE${S}T[0-9A-F]{18}$`));
    // what the guardian's browser posts is not enough: no val_id, nothing happens
    expect(await finishFeeSsl(sdb(), S, tranId, null, fetcher)).toEqual({ paid: false, paymentId: null, enrollmentId: id.e1 });
    const done = await finishFeeSsl(sdb(), S, tranId, "VAL1", fetcher);
    expect(done).toMatchObject({ paid: true, fresh: true, enrollmentId: id.e1 });
    // the notification after: the same receipt, not a second one, not fresh (no second SMS)
    expect(await finishFeeSsl(sdb(), S, tranId, "VAL1", fetcher)).toEqual({ paid: true, paymentId: done!.paymentId, enrollmentId: id.e1 });
    const pay = await db.payment.findUniqueOrThrow({ where: { id: done!.paymentId! }, include: { allocations: true } });
    expect([pay.method, pay.amount.toFixed(2), pay.trxId, pay.collectedById]).toEqual(["SSLCOMMERZ", "800.00", "BANK123", id.guardian]);
    expect(await owed()).toEqual(["1:550.00:PAID", "2:250.00:PARTIAL", "3:0.00:UNPAID"]);
  });

  it("SSLCommerz says the amount differs or the payment isn't valid: no receipt", async () => {
    let tranId = "";
    const fetcher: Fetcher = async (url, init) => {
      if (url.includes("/gwprocess/")) {
        tranId = new URLSearchParams(String(init?.body)).get("tran_id")!;
        return new Response(JSON.stringify({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/EasyCheckOut/y" }));
      }
      return new Response(JSON.stringify({ status: "VALID", tran_id: tranId, amount: "10.00" }));
    };
    await startFeePayment(sdb(), S, guardian(), id.e1, "100", "SSLCOMMERZ", ORIGIN, fetcher);
    expect(await finishFeeSsl(sdb(), S, tranId, "VAL2", fetcher)).toEqual({ paid: false, paymentId: null, enrollmentId: id.e1 });
    expect((await db.feeOnlinePayment.findUniqueOrThrow({ where: { tranId } })).status).toBe("FAILED");
    expect(await owed()).toEqual(["1:550.00:PAID", "2:250.00:PARTIAL", "3:0.00:UNPAID"]);
  });

  it("bKash (pretend): cancel takes nothing; success makes the receipt", async () => {
    forgetBkashTokens();
    const start = async () => {
      const r = await startFeePayment(sdb(), S, guardian(), id.e1, "250", "BKASH_PGW", ORIGIN);
      if (!r.ok) throw new Error(r.error);
      return r.url.split("/").pop()!;
    };
    const cancelled = await start();
    answerDemoPayment(cancelled, "cancel");
    expect(await finishFeeBkash(sdb(), S, cancelled, "cancel")).toEqual({ paid: false, paymentId: null, enrollmentId: id.e1 });
    const paid = await start();
    answerDemoPayment(paid, "success");
    // the address says "success" but our server asks bKash itself
    const r = await finishFeeBkash(sdb(), S, paid, "success");
    expect(r).toMatchObject({ paid: true, fresh: true });
    expect((await db.payment.findUniqueOrThrow({ where: { id: r!.paymentId! } })).method).toBe("BKASH_PGW");
    expect(await owed()).toEqual(["1:550.00:PAID", "2:500.00:PAID", "3:0.00:UNPAID"]);
  });

  it("the office took the same month meanwhile: paid, no receipt — shown to the office", async () => {
    forgetBkashTokens();
    const r = await startFeePayment(sdb(), S, guardian(), id.e1, "500", "BKASH_PGW", ORIGIN);
    if (!r.ok) throw new Error(r.error);
    const paymentID = r.url.split("/").pop()!;
    answerDemoPayment(paymentID, "success");
    const office = await collectPayment(sdb(), S, { enrollmentId: id.e1, invoiceIds: [id.mar], amount: "500", method: "CASH", trxId: "", paidOn: "2026-03-20" }, id.admin, "2026-03-20");
    expect(office.ok).toBe(true);
    expect(await finishFeeBkash(sdb(), S, paymentID, "success")).toEqual({ paid: true, paymentId: null, enrollmentId: id.e1 });
    const list = await listFeeOnlinePayments(sdb());
    expect(list.filter((x) => x.problem).map((x) => [x.method, x.amount, x.enrollment?.student.studentCode])).toEqual([["BKASH_PGW", "500.00", "2026-0001"]]);
    expect(await startFeePayment(sdb(), S, guardian(), id.e1, "100", "BKASH_PGW", ORIGIN)).toEqual({ ok: false, error: "nothingDue" });
  });

  it("a closed try; another school sees nothing", async () => {
    const t = await db.feeOnlinePayment.findFirstOrThrow({ where: { schoolId: S, status: "FAILED" } });
    expect(await closeFeeTry(sdb(), t.tranId, "cancelled")).toEqual({ paid: false, paymentId: null, enrollmentId: id.e1 });
    expect(await finishFeeSsl(forSchool(S + 999999), S, t.tranId, "VAL", async () => new Response("{}"))).toBeNull();
  });

  it("Sonali Payment Gateway (pretend): the return's Mode proves nothing; SPG's verify makes the receipt for the fee (its charge is the guardian's)", async () => {
    forgetSpgTokens();
    const apr = await invoice(4, "300.00");
    await savePaySettings(sdb(), S, settings({ feeSpgEnabled: "on", spgUsername: "demoSchool", spgPassword: "p", spgAccountNo: "0200012345678", spgSandbox: "on" }), actor);
    expect((await feePayOptions(sdb())).gateways).toEqual(["SPG"]);
    const start = async () => {
      const r = await startFeePayment(sdb(), S, guardian(), id.e1, "300", "SPG", ORIGIN);
      if (!r.ok) throw new Error(r.error);
      expect(r.url).toMatch(new RegExp(`^${ORIGIN}/dev/spg-demo/SPGDEMO`));
      const t = await db.feeOnlinePayment.findFirstOrThrow({ where: { schoolId: S, method: "SPG" }, orderBy: { id: "desc" } });
      return { session: r.url.split("/").pop()!, tranId: t.tranId };
    };
    // the guardian is still on SPG's page, but a forged "success" comes in: waiting, no receipt
    const early = await start();
    expect(await finishFeeSpg(sdb(), S, early.tranId, "success")).toEqual({ paid: false, paymentId: null, enrollmentId: id.e1, waiting: true });
    answerDemoSpg(early.session, "cancel");
    expect(await finishFeeSpg(sdb(), S, early.tranId, "cancel")).toEqual({ paid: false, paymentId: null, enrollmentId: id.e1 });
    expect(await db.feeOnlinePayment.findUniqueOrThrow({ where: { tranId: early.tranId } })).toMatchObject({ status: "FAILED", note: "spg:cancelled" });
    const ok = await start();
    answerDemoSpg(ok.session, "success");
    const r = await finishFeeSpg(sdb(), S, ok.tranId, "success");
    expect(r).toMatchObject({ paid: true, fresh: true });
    const pay = await db.payment.findUniqueOrThrow({ where: { id: r!.paymentId! } });
    expect([pay.method, pay.amount.toFixed(2), pay.trxId?.startsWith("SPGDEMO")]).toEqual(["SPG", "300.00", true]);
    expect((await db.invoice.findUniqueOrThrow({ where: { id: apr } })).status).toBe("PAID");
    // the same return again: the same receipt, not a second one
    expect(await finishFeeSpg(sdb(), S, ok.tranId, "success")).toEqual({ paid: true, paymentId: r!.paymentId, enrollmentId: id.e1 });
  });
});
