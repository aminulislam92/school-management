// npm run test:db — expense approval and vouchers (T21.4): the school's limit (৳5,000 before any
// setting); a waiting expense is counted nowhere (the month, the accounts, a grant) until approved;
// refused needs a reason and stays out; decided once; the voucher is stored privately and registered.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { accountBalances, ensureAccounts } from "@/server/finance/accounts";
import { addGrant, listGrants } from "@/server/finance/income";
import { addExpense, approvalLimit, decideExpense, monthExpenses, pendingExpenses, setExpenseVoucher } from "./expenses";
import type { ExpenseInput } from "./expense-schema";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let dir: string;
const sdb = () => forSchool(S);
const input = (amount: string): ExpenseInput => ({ date: "2026-12-05", category: "মেরামত", description: null, amount, method: "CASH", voucherNo: null });

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "voucher-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_DIR", dir);
  S = (await db.school.create({ data: { code: `ap-${run}`, nameBn: "অনুমোদন", nameEn: "Approval", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `ap-${run}@x.test` } })).id;
  await ensureAccounts(sdb(), S, "2026-12-01");
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.storedFile.deleteMany({ where });
  await db.expense.deleteMany({ where });
  await db.financeGrant.deleteMany({ where });
  await db.financeAccount.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("expense approval (T21.4)", () => {
  it("৳5,000 before any setting; a setting of none means never", async () => {
    expect(await approvalLimit(sdb())).toBe("5000.00");
    await db.schoolSetting.create({ data: { schoolId: S, weeklyHolidays: ["FRI"], expenseApprovalOver: null } });
    expect(await approvalLimit(sdb())).toBeNull();
    await db.schoolSetting.updateMany({ where: { schoolId: S }, data: { expenseApprovalOver: "5000.00" } });
  });

  it("waiting: counted nowhere; approved with a resolution number: counted; decided once", async () => {
    const g = await addGrant(sdb(), S, { title: "ভবন", giver: null, purpose: null }, actor);
    const small = await addExpense(sdb(), S, input("1000.00"), actor);
    const big = await addExpense(sdb(), S, input("8000.00"), actor, null, null, { grantId: g, approval: "PENDING" });
    expect(small > 0).toBe(true);
    expect((await monthExpenses(sdb(), "2026-12")).total).toBe("1000.00");
    expect((await accountBalances(sdb(), "2026-12-31")).accounts[0].expensesOut).toBe("1000.00");
    expect((await listGrants(sdb()))[0].spent).toBe("0.00");
    expect((await pendingExpenses(sdb())).map((p) => p.id)).toEqual([big]);

    expect(await decideExpense(sdb(), S, big, { approve: true, resolutionNo: " ১২/২০২৬ " }, actor)).toEqual({ ok: true, createdById: actor });
    expect(await decideExpense(sdb(), S, big, { approve: false, reason: "দেরিতে" }, actor)).toEqual({ ok: false, error: "decided" });
    const row = await db.expense.findUniqueOrThrow({ where: { id: big } });
    expect([row.approval, row.resolutionNo, row.approvedById]).toEqual(["APPROVED", "১২/২০২৬", actor]);
    expect((await monthExpenses(sdb(), "2026-12")).total).toBe("9000.00");
    expect((await listGrants(sdb()))[0].spent).toBe("8000.00");
  });

  it("refused: a reason is needed; it stays out of every sum", async () => {
    const id = await addExpense(sdb(), S, input("6000.00"), actor, null, null, { approval: "PENDING" });
    expect(await decideExpense(sdb(), S, id, { approve: false, reason: "" }, actor)).toEqual({ ok: false, error: "reason" });
    expect((await decideExpense(sdb(), S, id, { approve: false, reason: "বাজেটে নেই" }, actor)).ok).toBe(true);
    expect((await db.expense.findUniqueOrThrow({ where: { id } })).approval).toBe("REJECTED");
    expect((await monthExpenses(sdb(), "2026-12")).total).toBe("9000.00");
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "Expense", action: { in: ["APPROVE", "REJECT"] } } })).toBe(2);
  });

  it("the voucher: a PDF stored privately under expenses/, registered; not a picture or PDF: refused", async () => {
    const id = await addExpense(sdb(), S, input("500.00"), actor);
    expect(await setExpenseVoucher(sdb(), S, id, Buffer.from("hello"), actor)).toEqual({ ok: false, error: "type" });
    const r = await setExpenseVoucher(sdb(), S, id, Buffer.from("%PDF-1.4\n% a bill\n"), actor);
    expect(r.ok && r.key).toMatch(new RegExp(`^schools/${S}/expenses/${id}-[a-f0-9]+\\.pdf$`));
    expect((await db.storedFile.findFirstOrThrow({ where: { schoolId: S } })).kind).toBe("expenseVoucher");
  });
});
