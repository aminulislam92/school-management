// npm run test:db — the finance demo (T21.7) through the real rules: a bank account, a grant
// partly spent, other income (one voided), expenses (one waiting), a transfer, this year's budget
// with its bells; the balances add up; once only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { pendingExpenses } from "@/server/expenses/expenses";
import { accountBalances } from "@/server/finance/accounts";
import { budgetYear } from "@/server/finance/budget";
import { listGrants } from "@/server/finance/income";
import { DEMO_GRANT, fillFinanceDemo } from "./finance-demo";

const run = Date.now().toString(36);
const NOW = new Date("2026-12-08T06:00:00Z");
let S: number;
let admin: number;

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `fd-${run}`, nameBn: "হিসাব ডেমো", nameEn: "Finance Demo", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `fd-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  await db.user.create({ data: { schoolId: S, email: `fd-acc-${run}@x.test`, roles: { create: [{ role: "ACCOUNTANT" }] } } });
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.notification.deleteMany({ where });
  await db.financeBudget.deleteMany({ where });
  await db.expense.deleteMany({ where });
  await db.otherIncome.deleteMany({ where });
  await db.accountTransfer.deleteMany({ where });
  await db.financeGrant.deleteMany({ where });
  await db.financeAccount.deleteMany({ where });
  await db.financeHead.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("the finance demo (T21.7)", () => {
  it("accounts, a grant, income, expenses, a transfer and a budget; the numbers add up; once only", async () => {
    expect(await fillFinanceDemo(S, NOW)).toEqual({ accounts: 1, grants: 1, incomes: 7, voided: 1, expenses: 8, pending: 1, transfers: 1, budgets: 9 });
    const sdb = forSchool(S);

    // cash: 15000 + 40500 in − 20000 to the bank − 20300 spent; bank: 50000 + 210000 + 20000 − 104500
    const { accounts } = await accountBalances(sdb, "2026-12-08");
    expect(accounts.map((a) => [a.kind, a.balance])).toEqual([["CASH", "15200.00"], ["BANK", "175500.00"]]);
    const bank = await db.financeAccount.findFirstOrThrow({ where: { schoolId: S, kind: "BANK" } });
    expect(bank.accountLast4).toBe("4321");
    expect(JSON.stringify(await db.auditLog.findMany({ where: { schoolId: S, entity: "FinanceAccount" } }))).not.toContain("0000000004321");

    const [g] = await listGrants(sdb);
    expect([g.title, g.received, g.spent, g.left]).toEqual([DEMO_GRANT, "200000.00", "103000.00", "97000.00"]);
    expect(await db.otherIncome.count({ where: { schoolId: S, status: "VOID" } })).toBe(1);

    const waiting = await pendingExpenses(sdb);
    expect(waiting.map((w) => w.amount)).toEqual(["24000.00"]);
    expect(await db.notification.count({ where: { schoolId: S, kind: "expense.pending", userId: admin } })).toBe(1);

    const y = await budgetYear(sdb, 2026);
    const level = (name: string) => y.rows.find((r) => r.nameBn === name)?.level;
    expect([level("পরীক্ষার খরচ"), level("মেরামত ও রক্ষণাবেক্ষণ"), level("বিদ্যুৎ বিল"), level("আসবাব ও সরঞ্জাম")]).toEqual(["warn", "over", "ok", "ok"]);
    expect(await db.notification.count({ where: { schoolId: S, kind: "budget.alert" } })).toBe(2);

    expect(await fillFinanceDemo(S, NOW)).toEqual({ accounts: 0, grants: 0, incomes: 0, voided: 0, expenses: 0, pending: 0, transfers: 0, budgets: 0 });
    expect(await db.otherIncome.count({ where: { schoolId: S } })).toBe(8);
  }, 60_000);
});
