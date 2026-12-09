// npm run test:db — the budget (T21.5): saved per fiscal year (changes audited by head name),
// compared with approved expenses and other income of that year only; copied from the year before;
// the bell at 90% and over 100% of an expense head's budget, once each.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { budgetAlert, budgetYear, copyBudget, saveBudget } from "./budget";
import { activeHeads, ensureHeads } from "./heads";

const run = Date.now().toString(36);
let S: number;
let admin: number;
let power: number;
let grant: number;
const sdb = () => forSchool(S);
const spend = (amount: string, date: string, approval: "APPROVED" | "PENDING" = "APPROVED") =>
  db.expense.create({ data: { schoolId: S, headId: power, category: "বিদ্যুৎ বিল", amount, date: new Date(date), createdById: admin, approval } });

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `bg-${run}`, nameBn: "বাজেট", nameEn: "Budget", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `bg-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  await ensureHeads(sdb(), S);
  power = (await activeHeads(sdb(), "EXPENSE")).find((h) => h.nameBn === "বিদ্যুৎ বিল")!.id;
  grant = (await activeHeads(sdb(), "INCOME"))[0].id;
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.notification.deleteMany({ where });
  await db.financeBudget.deleteMany({ where });
  await db.expense.deleteMany({ where });
  await db.otherIncome.deleteMany({ where });
  await db.financeHead.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("the budget (T21.5)", () => {
  it("saved and audited by head name; actuals of the year only (approved expenses, other income)", async () => {
    expect(await saveBudget(sdb(), S, 2026, new Map([[power, "10000.00"], [grant, "50000.00"]]), admin)).toBe(2);
    expect(await saveBudget(sdb(), S, 2026, new Map([[power, "10000.00"]]), admin)).toBe(0); // nothing changed
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "FinanceBudget" } });
    expect(log.after).toMatchObject({ "বিদ্যুৎ বিল": "10000.00" });

    await spend("4000.00", "2026-08-10");
    await spend("3000.00", "2026-06-30"); // the year before
    await spend("2000.00", "2026-09-01", "PENDING"); // not approved
    await db.otherIncome.create({ data: { schoolId: S, receiptNo: `IN-2026-${run}`.slice(0, 20), headId: grant, date: new Date("2027-01-15"), amount: "20000.00", fromName: "মন্ত্রণালয়", createdById: admin } });
    const y = await budgetYear(sdb(), 2026);
    const p = y.rows.find((r) => r.id === power)!;
    expect([p.budget, p.actual, p.left, p.level]).toEqual(["10000.00", "4000.00", "6000.00", "ok"]);
    expect(y.rows.find((r) => r.id === grant)!.actual).toBe("20000.00");
    expect(y.totals.expenseBudget).toBe("10000.00");
  });

  it("the bell at 90% and over 100%, once each", async () => {
    expect(await budgetAlert(sdb(), S, power, "2026-10-01")).toBe(0); // 40%
    await spend("5000.00", "2026-10-01"); // 90%
    expect(await budgetAlert(sdb(), S, power, "2026-10-01")).toBe(1);
    expect(await budgetAlert(sdb(), S, power, "2026-10-02")).toBe(0); // told already
    await spend("1500.00", "2026-10-03"); // 105%
    expect(await budgetAlert(sdb(), S, power, "2026-10-03")).toBe(1);
    expect((await budgetYear(sdb(), 2026)).rows.find((r) => r.id === power)!.level).toBe("over");
  });

  it("copied from the year before, without touching what is set", async () => {
    await saveBudget(sdb(), S, 2027, new Map([[grant, "60000.00"]]), admin);
    expect(await copyBudget(sdb(), S, 2027, admin)).toBe(1); // only the power head
    const y = await budgetYear(sdb(), 2027);
    expect([y.rows.find((r) => r.id === power)!.budget, y.rows.find((r) => r.id === grant)!.budget]).toEqual(["10000.00", "60000.00"]);
  });
});
