// npm run test:db — other income and grants (T21.3): receipt numbers per school and year, the
// head / account / grant checked against the school, voiding, the month's total, a grant's
// received − spent, and the account balance taking the income (by account or by method).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { accountBalances, ensureAccounts, listAccounts } from "./accounts";
import { activeHeads, ensureHeads } from "./heads";
import { addGrant, addIncome, incomeReceipt, listGrants, monthIncome, setGrantClosed, voidIncome } from "./income";
import type { IncomeInput } from "./income-schema";

const run = Date.now().toString(36);
let S: number;
let O: number;
let actor: number;
let head: number;
const sdb = () => forSchool(S);
const entry = (x: Partial<IncomeInput> = {}): IncomeInput => ({ date: "2026-12-05", headId: head, amount: "5000.00", method: "CASH", accountId: null, grantId: null, fromName: "জনাব করিম", fromPhone: null, fromAddress: null, note: null, ...x });

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `in-${run}`, nameBn: "আয়", nameEn: "Income", levels: [] } })).id;
  O = (await db.school.create({ data: { code: `in2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `in-${run}@x.test` } })).id;
  await ensureHeads(sdb(), S);
  head = (await activeHeads(sdb(), "INCOME"))[0].id;
});

afterAll(async () => {
  const ids = { in: [S, O] };
  await db.otherIncome.deleteMany({ where: { schoolId: ids } });
  await db.expense.deleteMany({ where: { schoolId: ids } });
  await db.financeGrant.deleteMany({ where: { schoolId: ids } });
  await db.financeAccount.deleteMany({ where: { schoolId: ids } });
  await db.financeHead.deleteMany({ where: { schoolId: ids } });
  await db.auditLog.deleteMany({ where: { schoolId: S } });
  await db.user.deleteMany({ where: { schoolId: S } });
  await db.school.deleteMany({ where: { id: ids } });
});

describe("other income and grants (T21.3)", () => {
  it("receipt numbers count per year; the receipt shows the head and who received it", async () => {
    const a = await addIncome(sdb(), S, entry(), actor);
    const b = await addIncome(sdb(), S, entry({ amount: "250.50" }), actor);
    const c = await addIncome(sdb(), S, entry({ date: "2027-01-02" }), actor);
    expect([a.ok && a.receiptNo, b.ok && b.receiptNo, c.ok && c.receiptNo]).toEqual(["IN-2026-0001", "IN-2026-0002", "IN-2027-0001"]);
    const r = await incomeReceipt(sdb(), (a as { id: number }).id);
    expect([r?.receiptNo, r?.head.nameBn, r?.amount, r?.school.nameBn]).toEqual(["IN-2026-0001", "সরকারি অনুদান", "5000.00", "আয়"]);
  });

  it("an expense head, another school's account or a closed grant is refused", async () => {
    const expenseHead = (await activeHeads(sdb(), "EXPENSE"))[0].id;
    expect(await addIncome(sdb(), S, entry({ headId: expenseHead }), actor)).toEqual({ ok: false, errors: { headId: "headId" } });
    const theirs = await db.financeAccount.create({ data: { schoolId: O, kind: "CASH", name: "অন্যের", openingDate: new Date("2026-01-01"), methods: [] } });
    expect(await addIncome(sdb(), S, entry({ accountId: theirs.id }), actor)).toEqual({ ok: false, errors: { accountId: "account" } });
    const g = await addGrant(sdb(), S, { title: "পুরোনো", giver: null, purpose: null }, actor);
    await setGrantClosed(sdb(), S, g, true, actor);
    expect(await addIncome(sdb(), S, entry({ grantId: g }), actor)).toEqual({ ok: false, errors: { grantId: "grant" } });
  });

  it("void: the month's total leaves it out", async () => {
    const m = await monthIncome(sdb(), "2026-12");
    expect(m.total).toBe("5250.50");
    expect(await voidIncome(sdb(), S, m.rows.find((r) => r.amount === "250.50")!.id, "ভুল এন্ট্রি", actor)).toEqual({ ok: true });
    expect((await monthIncome(sdb(), "2026-12")).total).toBe("5000.00");
  });

  it("a grant: received − spent = left", async () => {
    const g = await addGrant(sdb(), S, { title: "লাইব্রেরি — SLIP", giver: "মন্ত্রণালয়", purpose: "বই" }, actor);
    await addIncome(sdb(), S, entry({ grantId: g, amount: "20000.00" }), actor);
    await db.expense.create({ data: { schoolId: S, category: "বই", amount: "7500.00", date: new Date("2026-12-06"), createdById: actor, grantId: g } });
    const row = (await listGrants(sdb())).find((x) => x.id === g)!;
    expect([row.received, row.spent, row.left]).toEqual(["20000.00", "7500.00", "12500.00"]);
  });

  it("the cash box takes the cash income from its opening date", async () => {
    await ensureAccounts(sdb(), S, "2026-12-01");
    const cash = (await listAccounts(sdb())).find((a) => a.kind === "CASH")!;
    const { accounts } = await accountBalances(sdb(), "2026-12-31");
    expect(accounts.find((a) => a.id === cash.id)?.incomeIn).toBe("25000.00"); // 5000 + 20000 (the 250.50 was voided; 2027 is later)
  });
});
