// npm run test:db — the finance reports (T21.6): the cash book (opening on the first day, running
// balance, closing), Receipts & Payments (opening + receipts − payments = closing), by head,
// givers — valid entries and approved expenses only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { ensureAccounts, listAccounts } from "./accounts";
import { activeHeads, ensureHeads } from "./heads";
import { createFormatter, createTranslator } from "next-intl";
import en from "../../../messages/en.json";
import { financeReport, type ReportIntl } from "./reports";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let cash: number;
const sdb = () => forSchool(S);
const school = { nameBn: "রিপোর্ট স্কুল", nameEn: "Report School" };
// next-intl/server works only inside a Next request: the test gives the English words itself.
const fr = createTranslator({ locale: "en", messages: en, namespace: "financeReports" });
const ef = createTranslator({ locale: "en", messages: en, namespace: "exportFiles" });
const intl: ReportIntl = {
  t: (k, v) => (fr as unknown as (k: string, v?: Record<string, string | number>) => string)(k, v),
  te: (k, v) => (ef as unknown as (k: string, v?: Record<string, string | number>) => string)(k, v),
  format: createFormatter({ locale: "en", timeZone: "Asia/Dhaka" }),
  bn: false,
};
const q = (kind: "book" | "rp" | "heads" | "donors", from: string, to: string) => financeReport(sdb(), school, { kind, from, to, account: kind === "book" ? cash : null }, new Date("2026-12-31T06:00:00Z"), intl);
const numbers = (rows: unknown[][]) => rows.map((r) => r.filter((v) => typeof v === "number"));

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `fr-${run}`, nameBn: school.nameBn, nameEn: school.nameEn, levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `fr-${run}@x.test` } })).id;
  await ensureHeads(sdb(), S);
  await ensureAccounts(sdb(), S, "2026-12-01");
  cash = (await listAccounts(sdb()))[0].id;
  await sdb().financeAccount.updateMany({ where: { id: cash }, data: { openingBalance: "1000.00" } });
  const inc = (await activeHeads(sdb(), "INCOME"))[2].id; // donations
  const exp = (await activeHeads(sdb(), "EXPENSE"))[1].id; // electricity
  const income = (n: number, date: string, amount: string, fromName: string, status: "VALID" | "VOID" = "VALID") =>
    db.otherIncome.create({ data: { schoolId: S, receiptNo: `IN-2026-${String(n).padStart(4, "0")}`, headId: inc, date: new Date(date), amount, fromName, createdById: actor, status } });
  await income(1, "2026-12-03", "500.00", "করিম");
  await income(2, "2026-12-10", "300.00", "করিম");
  await income(3, "2026-12-11", "200.00", "রহিম");
  await income(4, "2026-12-12", "999.00", "ভুল", "VOID");
  const spend = (date: string, amount: string, approval: "APPROVED" | "PENDING" = "APPROVED") =>
    db.expense.create({ data: { schoolId: S, headId: exp, category: "বিদ্যুৎ বিল", amount, date: new Date(date), createdById: actor, approval } });
  await spend("2026-12-05", "400.00");
  await spend("2026-12-12", "100.00");
  await spend("2026-12-13", "7000.00", "PENDING");
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.otherIncome.deleteMany({ where });
  await db.expense.deleteMany({ where });
  await db.financeAccount.deleteMany({ where });
  await db.financeHead.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("finance reports (T21.6)", () => {
  it("the cash book from the 6th: opening = 1000 + 500 − 400; then each line with the running balance", async () => {
    const r = (await q("book", "2026-12-06", "2026-12-31"))!;
    expect(numbers(r.table.rows)).toEqual([[1100], [300, 1400], [200, 1600], [100, 1500], [500, 100, 1500]]);
  });

  it("receipts & payments: opening + receipts − payments = closing (void and waiting left out)", async () => {
    const r = (await q("rp", "2026-12-06", "2026-12-31"))!;
    const n = numbers(r.table.rows).flat();
    expect(n[0]).toBe(1100); // opening
    expect(n.at(-1)).toBe(1100 + 500 - 100); // closing
  });

  it("by head over the month: fees 0, donations 1000, electricity 500, surplus 500", async () => {
    const r = (await q("heads", "2026-12-01", "2026-12-31"))!;
    expect(numbers(r.table.rows)).toEqual([[], [0], [1000], [1000], [], [500], [500], [500]]);
  });

  it("givers: by name, the biggest first, with a total", async () => {
    const r = (await q("donors", "2026-12-01", "2026-12-31"))!;
    expect(r.table.rows).toEqual([["করিম", null, 2, 800], ["রহিম", null, 1, 200], [expect.any(String), null, 3, 1000]]);
  });

  it("a book for an account that isn't there: nothing", async () => {
    expect(await financeReport(sdb(), school, { kind: "book", from: "2026-12-01", to: "2026-12-31", account: 99_999_999 }, new Date(), intl)).toBeNull();
  });
});
