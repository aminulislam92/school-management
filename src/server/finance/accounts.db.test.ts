// npm run test:db — cash and bank accounts (T21.2): the first cash box; an account's balance from
// its opening date (fees by method, expenses by account or method, transfers); a method in one
// switched-on account; the number sealed and only its last 4 digits in the log; a voided transfer
// counts no more; money no account takes is named.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { accountBalances, addTransfer, ensureAccounts, listAccounts, saveAccount, voidTransfer } from "./accounts";
import type { AccountInput } from "./accounts-schema";

const run = Date.now().toString(36);
const TODAY = "2026-12-09";
let S: number;
let actor: number;
let enrollmentId: number;
const sdb = () => forSchool(S);
const bank = (x: Partial<AccountInput> = {}): AccountInput => ({ kind: "BANK", name: "সোনালী ব্যাংক", bankName: "সোনালী ব্যাংক", branch: null, accountNo: "012345678901", openingBalance: "10000.00", openingDate: "2026-12-01", methods: ["BANK", "SPG"], isActive: true, ...x });
const pay = (method: "CASH" | "BANK" | "BKASH", amount: string, paidAt: string, n: number) =>
  db.payment.create({ data: { schoolId: S, receiptNo: `ac-${run}-${n}`, enrollmentId, amount, method, paidAt: new Date(paidAt), collectedById: actor } });
const spend = (method: "CASH" | "BANK", amount: string, date: string, accountId: number | null = null) =>
  db.expense.create({ data: { schoolId: S, category: "x", amount, method, date: new Date(date), createdById: actor, accountId } });

beforeAll(async () => {
  vi.stubEnv("SECRET_BOX_KEY", Buffer.alloc(32, 7).toString("base64"));
  S = (await db.school.create({ data: { code: `ac-${run}`, nameBn: "হিসাব", nameEn: "Accounts", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `ac-${run}@x.test` } })).id;
  const session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 6 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: cls, name: "ক" } })).id;
  const st = await db.student.create({ data: { schoolId: S, studentCode: `ac-${run}`, nameBn: "ছাত্র", nameEn: "S", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
  enrollmentId = (await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: session, classId: cls, sectionId: sec, roll: 1 } })).id;
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.accountTransfer.deleteMany({ where });
  await db.expense.deleteMany({ where });
  await db.payment.deleteMany({ where });
  await db.financeAccount.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  vi.unstubAllEnvs();
});

describe("cash and bank accounts (T21.2)", () => {
  it("the first time: a cash box for cash from today with 0; once only", async () => {
    expect(await ensureAccounts(sdb(), S, TODAY)).toBe(true);
    expect(await ensureAccounts(sdb(), S, TODAY)).toBe(false);
    const [cash] = await listAccounts(sdb());
    expect([cash.kind, cash.methods, cash.openingBalance, cash.openingDate]).toEqual(["CASH", ["CASH", "OTHER"], "0.00", TODAY]);
  });

  it("a bank account: the number sealed, the last 4 shown and logged, never the number; a method in one account only", async () => {
    const r = await saveAccount(sdb(), S, null, bank(), actor);
    expect(r.ok).toBe(true);
    const row = await db.financeAccount.findFirstOrThrow({ where: { schoolId: S, kind: "BANK" } });
    expect(row.accountLast4).toBe("8901");
    expect(row.accountNoSealed).not.toContain("012345678901");
    const log = JSON.stringify(await db.auditLog.findMany({ where: { schoolId: S, entity: "FinanceAccount" } }));
    expect(log).not.toContain("012345678901");
    expect(log).toContain("8901");
    expect(await saveAccount(sdb(), S, null, bank({ name: "আরেকটা", methods: ["SPG"] }), actor)).toEqual({ ok: false, errors: { methods: "clash:SPG" } });
  });

  it("the balance from the opening date: fees by method, expenses by account or method, transfers; a voided transfer no more", async () => {
    const [cash, bankAcc] = await listAccounts(sdb());
    await sdb().financeAccount.updateMany({ where: { id: cash.id }, data: { openingDate: new Date("2026-12-01"), openingBalance: "500.00" } });
    await pay("CASH", "1000.00", "2026-12-02T04:00:00Z", 1);
    await pay("CASH", "999.00", "2026-11-30T04:00:00Z", 2); // before the opening date
    await pay("BANK", "2000.00", "2026-12-03T04:00:00Z", 3);
    await pay("BKASH", "300.00", "2026-12-03T04:00:00Z", 4); // no account takes bKash
    await spend("CASH", "200.00", "2026-12-04");
    await spend("CASH", "150.00", "2026-12-05", bankAcc.id); // paid in cash text, but from the bank
    expect((await addTransfer(sdb(), S, { fromId: cash.id, toId: bankAcc.id, amount: "1000.00", date: "2026-12-06", note: "জমা" }, actor)).ok).toBe(true);
    const wrong = await addTransfer(sdb(), S, { fromId: bankAcc.id, toId: cash.id, amount: "50.00", date: "2026-12-07", note: null }, actor);
    expect(wrong.ok).toBe(true);
    const t = await db.accountTransfer.findFirstOrThrow({ where: { schoolId: S, amount: "50.00" } });
    expect(await voidTransfer(sdb(), S, t.id, "ভুল এন্ট্রি", actor)).toEqual({ ok: true });

    const { accounts, unassigned } = await accountBalances(sdb(), TODAY);
    const c = accounts.find((a) => a.id === cash.id)!;
    const b = accounts.find((a) => a.id === bankAcc.id)!;
    expect([c.feesIn, c.expensesOut, c.transfersOut, c.balance]).toEqual(["1000.00", "200.00", "1000.00", "300.00"]); // 500 + 1000 − 200 − 1000
    expect([b.feesIn, b.expensesOut, b.transfersIn, b.balance]).toEqual(["2000.00", "150.00", "1000.00", "12850.00"]); // 10000 + 2000 − 150 + 1000
    expect(unassigned).toEqual(["BKASH"]);
  });
});
